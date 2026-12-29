import type { GoogleSignIn, GoogleSignInResponse } from '@katinails/contracts';
import { canonicalEmail, normalizeEmailForDuplicates } from '@katinails/domain';
import { ApiError } from '../errors.ts';
import type { Device, LinkedAccount, UnitOfWork } from '../ports/repositories.ts';
import type { AuthGateway, GoogleIdentity, GoogleTokenVerifier } from '../ports/services.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { Secrets } from '../secrets.ts';
import { settleSignIns } from '../sign-in-settle.ts';
import { type Claimed, type CommandResponse, LostClaimError, runOnce } from './idempotency.ts';
import { SESSION_LIMITS } from './usage-limits.ts';

export const GOOGLE_SESSION_COMMAND = 'create_google_session';

export interface GoogleSessionDependencies {
  unitOfWork: UnitOfWork;
  auth: AuthGateway;
  google: GoogleTokenVerifier;
  secrets: Secrets;
}

export interface GoogleSessionRequest {
  form: GoogleSignIn;
  key: string;
  body: string;
  ip: string;
  device: Device;
}

/** Inicia sesión con un token de Google. Un correo sin cuenta crea la suya. */
export async function createGoogleSession(
  dependencies: GoogleSessionDependencies,
  { form, key, body, ip, device }: GoogleSessionRequest,
  trace: RequestTrace,
): Promise<CommandResponse> {
  const { unitOfWork, auth, google, secrets } = dependencies;
  const { idToken, nonce } = form;
  const bucket = await secrets.bucket(GOOGLE_SESSION_COMMAND, 'ip', ip);
  const limits = [{ bucket, limit: SESSION_LIMITS.ip }];
  const command = { command: GOOGLE_SESSION_COMMAND, key, body, limits };
  return runOnce(dependencies, command, trace, async (claimed, finish) => {
    const identity = await trace.external(() => google.verify(idToken, nonce));
    if (!identity) throw new ApiError('invalid_credentials');
    if (!identity.emailVerified) throw new ApiError('google_email_unverified');

    const link = () => linkAccount(unitOfWork, { identity, claimed, device }, trace);
    const known = await link();
    const { accountId, session } = await trace.external(() =>
      auth.openGoogleSession({ idToken, nonce }),
    );
    // Con un correo nuevo, la cuenta existe desde que Auth abre la sesión.
    const account = known ?? (await link());
    if (account?.id !== accountId) throw new Error('Auth abrió la sesión de otra cuenta.');
    // Alguien registró ese correo en medio: la toma también cerró esta sesión. Al repetir, entra.
    if (!known && account.state === 'claimed') throw new ApiError('request_in_progress');

    const response: GoogleSignInResponse = {
      session,
      accountId,
      email: account.email,
      emailVerified: true,
      needsOnboarding: !account.hasProfile,
      accountClaimed: account.state === 'claimed',
    };
    return unitOfWork.run(({ idempotency }) =>
      finish(idempotency, { status: 201, body: JSON.stringify(response) }),
    );
  });
}

interface LinkRequest {
  identity: GoogleIdentity;
  claimed: Claimed;
  device: Device;
}

/**
 * Vincula Google a la cuenta de ese correo, si la hay. Si su correo no estaba verificado, la cuenta
 * pasa a quien entró con Google: queda en la auditoría y se cierran todas sus sesiones.
 */
async function linkAccount(
  unitOfWork: UnitOfWork,
  { identity, claimed, device }: LinkRequest,
  { requestId }: RequestTrace,
): Promise<LinkedAccount | undefined> {
  const email = canonicalEmail(identity.email);
  const emailNormalized = normalizeEmailForDuplicates(email);
  const account = await unitOfWork.run(async (repositories) => {
    const { accounts, idempotency, audit } = repositories;
    const found = await accounts.linkGoogle({ sub: identity.sub, email, emailNormalized });
    if (!found) return undefined;
    if (found.state === 'blocked') throw new ApiError('forbidden');
    // Con la cuenta anotada, la sesión guardada se entrega solo durante 5 minutos. Va antes de
    // actuar a su nombre: después, la llave no se ve.
    if (!(await idempotency.saveResource(claimed, found.id))) throw new LostClaimError();
    if (found.state === 'claimed') {
      await repositories.actAsClient(found.id);
      await audit.record({
        action: 'account_claimed_by_google',
        entityType: 'account',
        entityId: found.id,
        requestId,
        device,
        details: {},
      });
    }
    return found;
  });
  if (account?.state === 'claimed') {
    // La base ya las cerró: se repite por las que se estaban abriendo.
    await settleSignIns();
    await unitOfWork.run(async (repositories) => {
      await repositories.actAsClient(account.id);
      await repositories.accounts.closeOwnSessions();
    });
  }
  return account;
}
