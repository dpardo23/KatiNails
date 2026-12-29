import type { EmailVerificationResponse } from '@katinails/contracts';
import { checkCodeAttempt, resendWaitSeconds } from '@katinails/domain';
import type { EmailCodes } from '../email-codes.ts';
import { ApiError } from '../errors.ts';
import type { Device, UnitOfWork } from '../ports/repositories.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { Secrets } from '../secrets.ts';
import { type ClientRequest, runClientCommand } from './client-command.ts';
import type { CommandResponse } from './idempotency.ts';
import { issueCode } from './issue-code.ts';
import { consumeOrReject, NEW_CODES_LIMITS } from './usage-limits.ts';

export const VERIFY_EMAIL_COMMAND = 'verify_email';
export const REQUEST_CODE_COMMAND = 'request_verification_code';

const KIND = 'email_verification';

export interface EmailVerificationDependencies {
  unitOfWork: UnitOfWork;
  secrets: Secrets;
  codes: EmailCodes;
}

/** Comprueba el código y marca el correo como verificado. */
export function verifyEmail(
  dependencies: EmailVerificationDependencies,
  request: ClientRequest & { code: string; device: Device },
  trace: RequestTrace,
): Promise<CommandResponse> {
  const { accountId, code, device } = request;
  return runClientCommand(
    dependencies,
    VERIFY_EMAIL_COMMAND,
    request,
    trace,
    async ({ emailCodes, audit }) => {
      const contact = await emailCodes.lockContact(accountId);
      if (contact.emailVerifiedAt) return new ApiError('email_already_verified');
      const stored = await emailCodes.find(accountId, KIND);
      if (!stored) return new ApiError('code_expired');

      const { codes } = dependencies;
      const matches = await codes.matches(KIND, stored.id, accountId, code, stored.hash);
      const attempt = checkCodeAttempt(stored, matches, stored.now);
      if ('attempts' in attempt) await emailCodes.setAttempts(accountId, KIND, attempt.attempts);
      if (attempt.result === 'code_invalid') {
        return new ApiError('code_invalid', { attemptsLeft: attempt.attemptsLeft });
      }
      if (attempt.result !== 'verified') return new ApiError(attempt.result);

      await emailCodes.markVerified(accountId);
      await audit.record({
        action: 'email_verified',
        entityType: 'account',
        entityId: accountId,
        requestId: trace.requestId,
        device,
        details: {},
      });
      const response: EmailVerificationResponse = { emailVerified: true };
      return { status: 200, body: JSON.stringify(response) };
    },
  );
}

/** Envía un código nuevo, que reemplaza al anterior. */
export async function requestVerificationCode(
  dependencies: EmailVerificationDependencies,
  request: ClientRequest,
  trace: RequestTrace,
): Promise<CommandResponse> {
  const { accountId } = request;
  const { codes, secrets } = dependencies;
  // Un contador por ventana: el de una hora borra los intentos que el de un día necesita.
  const dayBucket = await secrets.bucket(REQUEST_CODE_COMMAND, 'user_day', accountId);
  const hourBucket = await secrets.bucket(REQUEST_CODE_COMMAND, 'user', accountId);
  return runClientCommand(
    dependencies,
    REQUEST_CODE_COMMAND,
    request,
    trace,
    async (repositories) => {
      const { emailCodes } = repositories;
      const { email, locale, emailVerifiedAt } = await emailCodes.lockContact(accountId);
      if (emailVerifiedAt) return new ApiError('email_already_verified');
      const last = await emailCodes.find(accountId, KIND);
      const retryAfter = last ? resendWaitSeconds(last.createdAt, last.now) : 0;
      // Todas las esperas son pasajeras: después, la misma llave vuelve a intentarlo.
      if (retryAfter > 0) throw new ApiError('resend_too_soon', { retryAfter });
      await consumeOrReject(repositories, dayBucket, NEW_CODES_LIMITS.day);
      await consumeOrReject(repositories, hourBucket, NEW_CODES_LIMITS.hour);

      await issueCode(repositories, codes, KIND, { accountId, email, locale });
      return { status: 202, body: '{}' };
    },
  );
}
