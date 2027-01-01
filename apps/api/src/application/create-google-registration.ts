import type { GoogleRegistration, GoogleRegistrationResponse } from '@katinails/contracts';
import { canonicalEmail, normalizeEmailForDuplicates } from '@katinails/domain';
import { ApiError } from '../errors.ts';
import type { Device, UnitOfWork } from '../ports/repositories.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { Secrets } from '../secrets.ts';
import { type ClientRequest, runClientCommand } from './client-command.ts';
import type { CommandResponse } from './idempotency.ts';
import { LEGAL_VERSION } from './legal-version.ts';

export const GOOGLE_REGISTRATION_COMMAND = 'create_google_registration';

export interface GoogleRegistrationDependencies {
  unitOfWork: UnitOfWork;
  secrets: Secrets;
}

/** Crea el perfil de quien entró con Google por primera vez. */
export function createGoogleRegistration(
  dependencies: GoogleRegistrationDependencies,
  request: ClientRequest & { form: GoogleRegistration; device: Device },
  trace: RequestTrace,
): Promise<CommandResponse> {
  const { accountId, form, device } = request;
  const { phone } = form;
  return runClientCommand(
    dependencies,
    GOOGLE_REGISTRATION_COMMAND,
    request,
    trace,
    async ({ accounts, emailCodes, audit }) => {
      // Va primero: quien repite el paso repite también su propio celular.
      if (await accounts.hasProfile(accountId)) return new ApiError('profile_already_exists');
      const googleEmail = await accounts.findGoogleEmail();
      if (googleEmail === null) throw new ApiError('forbidden');
      if (phone && (await accounts.isPhoneTaken(phone))) return new ApiError('phone_taken');
      const email = canonicalEmail(googleEmail);
      const emailNormalized = normalizeEmailForDuplicates(email);
      if (await accounts.isEmailTaken(emailNormalized)) return new ApiError('email_taken');

      await accounts.createProfile({
        accountId,
        form: { ...form, email },
        emailNormalized,
        legalVersion: LEGAL_VERSION,
        device,
      });
      // Google ya lo comprobó. Va en la misma transacción: el perfil nunca queda sin verificar.
      await emailCodes.markVerified(accountId);
      await audit.record({
        action: 'account_registered',
        entityType: 'account',
        entityId: accountId,
        requestId: trace.requestId,
        device,
        details: { channel: 'google' },
      });
      const response: GoogleRegistrationResponse = { profileComplete: phone !== undefined };
      return { status: 201, body: JSON.stringify(response) };
    },
  );
}
