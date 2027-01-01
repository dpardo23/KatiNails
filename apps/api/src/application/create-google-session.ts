import type { GoogleSignIn, GoogleSignInResponse } from '@katinails/contracts';
import { canonicalEmail, normalizeEmailForDuplicates } from '@katinails/domain';
import { ApiError } from '../errors.ts';
import type {
  AccountRepository,
  Device,
  IdempotencyRepository,
  UnitOfWork,
} from '../ports/repositories.ts';
import type { AuthGateway, GoogleTokenVerifier } from '../ports/services.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { Secrets } from '../secrets.ts';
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

    const email = canonicalEmail(identity.email);
    const emailNormalized = normalizeEmailForDuplicates(email);
    const person = { sub: identity.sub, email, emailNormalized };
    const known = await linkAccount(unitOfWork, { person, claimed, device }, trace);

    const opened = await trace.external(() => auth.openGoogleSession({ idToken, nonce }));
    if (known?.id && opened?.accountId !== known.id) {
      throw new Error('Auth no abrió la sesión de esa cuenta.');
    }
    // El correo ya no está libre: al repetir, se vincula a su cuenta.
    if (!opened) throw new ApiError('request_in_progress');

    const { accountId, session } = opened;
    const response: GoogleSignInResponse = {
      session,
      accountId,
      email: known?.email ?? email,
      emailVerified: true,
      needsOnboarding: !known?.hasProfile,
      accountClaimed: known !== undefined && known.state !== 'linked',
    };
    return unitOfWork.run(async ({ accounts, idempotency }) => {
      await accounts.finishGoogle(person.sub);
      if (!known?.id) await saveAccount(idempotency, claimed, accountId);
      return finish(idempotency, { status: 201, body: JSON.stringify(response) });
    });
  });
}

/** Con la cuenta anotada en la llave, la sesión guardada se entrega solo durante 5 minutos. */
async function saveAccount(idempotency: IdempotencyRepository, claimed: Claimed, id: string) {
  if (!(await idempotency.saveResource(claimed, id))) throw new LostClaimError();
}

interface LinkRequest {
  person: Parameters<AccountRepository['linkGoogle']>[0];
  claimed: Claimed;
  device: Device;
}

/**
 * La cuenta de ese correo, ya vinculada a Google, si la hay. Sin `id`, Auth todavía tiene que crearla.
 * Un reinicio queda en la auditoría con el id de la cuenta anterior, que ya no existe.
 */
async function linkAccount(
  unitOfWork: UnitOfWork,
  { person, claimed, device }: LinkRequest,
  { requestId }: RequestTrace,
) {
  const account = await unitOfWork.run(async ({ accounts, idempotency, audit }) => {
    const found = await accounts.linkGoogle(person);
    // Un rechazo se devuelve: lanzarlo aquí desharía el permiso que la base anuló.
    if (!found || !('id' in found)) return found;
    if (found.state === 'restarted') {
      await audit.record({
        action: 'account_claimed_by_google',
        entityType: 'account',
        entityId: found.id,
        requestId,
        device,
        details: {},
      });
      return { ...found, id: null };
    }
    if (found.id) await saveAccount(idempotency, claimed, found.id);
    return found;
  });
  if (!account || 'id' in account) return account;
  throw new ApiError(account.state === 'blocked' ? 'forbidden' : 'request_in_progress');
}
