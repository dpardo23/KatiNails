import type {
  PasswordReset,
  PasswordResetRequest,
  PasswordResetResponse,
} from '@katinails/contracts';
import { checkCodeAttempt, checkPassword } from '@katinails/domain';
import type { EmailCodes } from '../email-codes.ts';
import { ApiError } from '../errors.ts';
import type { Device, Repositories, ResetAccount, UnitOfWork } from '../ports/repositories.ts';
import type { AuthGateway, CaptchaVerifier } from '../ports/services.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { Secrets } from '../secrets.ts';
import { signInBuckets } from './create-session.ts';
import { type CommandResponse, type Finish, rejection, runOnce } from './idempotency.ts';
import { issueCode } from './issue-code.ts';
import { consumeOrReject, PUBLIC_COMMAND_LIMITS, RESET_CODES_LIMITS } from './usage-limits.ts';

export const REQUEST_RESET_COMMAND = 'request_password_reset';
export const CONFIRM_RESET_COMMAND = 'confirm_password_reset';

const KIND = 'password_reset';
/** Contra esta huella se compara el código de un correo sin cuenta. */
const NO_HASH = new Uint8Array(32);

export interface PasswordResetDependencies {
  unitOfWork: UnitOfWork;
  auth: AuthGateway;
  captcha: CaptchaVerifier;
  secrets: Secrets;
  codes: EmailCodes;
}

interface PublicRequest<T> {
  form: T;
  key: string;
  body: string;
  ip: string;
}

/** Corre un comando sin sesión: tope por IP, y después el captcha. */
async function runPublicCommand(
  dependencies: PasswordResetDependencies,
  command: string,
  { form, key, body, ip }: PublicRequest<{ turnstileToken: string }>,
  trace: RequestTrace,
  work: (finish: Finish) => Promise<CommandResponse>,
): Promise<CommandResponse> {
  const { captcha, secrets } = dependencies;
  const bucket = await secrets.bucket(command, 'ip_attempts', ip);
  const limits = [{ bucket, limit: PUBLIC_COMMAND_LIMITS.ipAttempts }];
  return runOnce(dependencies, { command, key, body, limits }, trace, async (_claimed, finish) => {
    if (!(await trace.external(() => captcha.verify(form.turnstileToken, key)))) {
      throw new ApiError('captcha_failed');
    }
    return work(finish);
  });
}

/** Contador de códigos por hora de un correo. También nombra sus intentos cuando no tiene cuenta. */
const emailBucket = (secrets: Secrets, email: string) =>
  secrets.bucket(REQUEST_RESET_COMMAND, 'email', email);

/** Envía un código si el correo tiene cuenta. Responde y espera igual si no la tiene. */
export async function requestPasswordReset(
  dependencies: PasswordResetDependencies,
  request: PublicRequest<PasswordResetRequest>,
  trace: RequestTrace,
): Promise<CommandResponse> {
  const { unitOfWork, secrets, codes } = dependencies;
  const { form, ip } = request;
  const { email } = form;
  const waitBucket = await secrets.bucket(REQUEST_RESET_COMMAND, 'email_wait', email);
  const hourBucket = await emailBucket(secrets, email);
  const emailAndIp = JSON.stringify([email, ip]);
  const emailIpBucket = await secrets.bucket(REQUEST_RESET_COMMAND, 'email_ip_day', emailAndIp);
  const emailDayBucket = await secrets.bucket(REQUEST_RESET_COMMAND, 'email_day', email);
  const ipDayBucket = await secrets.bucket(REQUEST_RESET_COMMAND, 'ip_day', ip);
  return runPublicCommand(dependencies, REQUEST_RESET_COMMAND, request, trace, (finish) =>
    unitOfWork.run(async (repositories) => {
      const { accounts, resetDecoys, idempotency } = repositories;
      await consumeOrReject(repositories, waitBucket, RESET_CODES_LIMITS.wait, 'resend_too_soon');
      await consumeOrReject(repositories, hourBucket, RESET_CODES_LIMITS.hour);
      await consumeOrReject(repositories, emailIpBucket, RESET_CODES_LIMITS.emailIpDay);
      await consumeOrReject(repositories, emailDayBucket, RESET_CODES_LIMITS.emailDay);
      // Al final: cada contador queda bloqueado hasta terminar, y este lo comparten varios correos.
      await consumeOrReject(repositories, ipDayBucket, RESET_CODES_LIMITS.ipDay);

      const account = await accounts.findForReset(email);
      if (account) {
        const { id: accountId, locale } = account;
        await issueCode(repositories, codes, KIND, { accountId, email, locale });
      } else {
        // Tantas consultas como con cuenta: el tiempo tampoco la revela.
        await resetDecoys.restart(hourBucket);
        await resetDecoys.deleteExpired();
      }
      return finish(idempotency, { status: 202, body: '{}' });
    }),
  );
}

type CheckedCode = { rejected: CommandResponse } | { account: ResetAccount };

/** Cambia la contraseña con el código. Supabase Auth cierra todas las sesiones de la cuenta. */
export async function confirmPasswordReset(
  dependencies: PasswordResetDependencies,
  request: PublicRequest<PasswordReset> & { device: Device },
  trace: RequestTrace,
): Promise<CommandResponse> {
  const { unitOfWork, auth, secrets } = dependencies;
  const { form, ip, device } = request;
  const { requestId } = trace;
  const bucket = await emailBucket(secrets, form.email);
  const failureBuckets = await signInBuckets(secrets, ip, form.email);
  const run = async (finish: Finish) => {
    const checked = await unitOfWork.run<CheckedCode>(async (repositories) => {
      const result = await spendCode(repositories, dependencies.codes, form, bucket);
      // Un rechazo se devuelve: lanzarlo desharía el intento contado.
      return result instanceof ApiError
        ? { rejected: await finish(repositories.idempotency, rejection(result, requestId)) }
        : { account: result };
    });
    if ('rejected' in checked) return checked.rejected;

    const { id, role } = checked.account;
    await trace.external(() => auth.changePassword(id, form.password));
    return unitOfWork.run(async ({ signInFailures, audit, idempotency }) => {
      await signInFailures.lock(failureBuckets);
      await signInFailures.save(failureBuckets.email, undefined);
      if (role !== 'client') {
        await audit.record({
          action: 'password_changed',
          entityType: 'account',
          entityId: id,
          requestId,
          device,
          details: {},
        });
      }
      const response: PasswordResetResponse = { passwordChanged: true };
      return finish(idempotency, { status: 200, body: JSON.stringify(response) });
    });
  };
  return runPublicCommand(dependencies, CONFIRM_RESET_COMMAND, request, trace, run);
}

/**
 * Comprueba el código y lo gasta antes de cambiar la contraseña: dos solicitudes a la vez no lo usan
 * dos veces. Un correo sin cuenta recorre los mismos pasos y nunca acierta.
 */
async function spendCode(
  { accounts, emailCodes, resetDecoys }: Repositories,
  codes: EmailCodes,
  { email, code, password }: PasswordReset,
  bucket: string,
): Promise<ResetAccount | ApiError> {
  const account = await accounts.findForReset(email);
  const lockCode = async () => {
    if (account) return emailCodes.lock(account.id, KIND);
    const decoy = await resetDecoys.lock(bucket);
    return decoy && { ...decoy, id: bucket, hash: NO_HASH };
  };
  const stored = await lockCode();
  // Antes que los intentos: un código vencido responde igual aunque estuviera agotado.
  if (!stored || stored.now >= stored.expiresAt) return new ApiError('code_expired');

  const accountId = account?.id ?? bucket;
  const isSame = await codes.matches(KIND, stored.id, accountId, code, stored.hash);
  const attempt = checkCodeAttempt(stored, account !== undefined && isSame, stored.now);
  if ('attempts' in attempt) {
    if (account) await emailCodes.setAttempts(account.id, KIND, attempt.attempts);
    else await resetDecoys.setAttempts(bucket, attempt.attempts);
  }
  if (attempt.result === 'code_invalid') {
    return new ApiError('code_invalid', { attemptsLeft: attempt.attemptsLeft });
  }
  if (attempt.result !== 'verified') return new ApiError(attempt.result);
  if (!account) throw new Error('Un correo sin cuenta no tiene un código correcto.');

  // Solo con el código correcto: antes, el rechazo revelaría el nombre o el celular.
  const { firstNames, lastNames, phone } = account;
  const owner = { names: [firstNames, lastNames], email, phone: phone ?? '' };
  if (checkPassword(password, owner).length > 0) {
    return new ApiError('validation_failed', { fields: ['password'] });
  }
  await emailCodes.expire(account.id, KIND);
  return account;
}
