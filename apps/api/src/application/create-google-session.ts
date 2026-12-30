import type { GoogleSignIn, GoogleSignInResponse } from '@katinails/contracts';
import { canonicalEmail, normalizeEmailForDuplicates } from '@katinails/domain';
import { ApiError } from '../errors.ts';
import type {
  AccountRepository,
  Device,
  IdempotencyRepository,
  LinkedAccount,
  UnitOfWork,
} from '../ports/repositories.ts';
import type { AuthGateway, GoogleTokenVerifier } from '../ports/services.ts';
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

    const email = canonicalEmail(identity.email);
    const emailNormalized = normalizeEmailForDuplicates(email);
    const person = { sub: identity.sub, email, emailNormalized };
    const known = await linkAccount(unitOfWork, { person, claimed, device }, trace);
    const isClaimed = known?.state === 'claimed';
    if (isClaimed) {
      // La toma se repite entera por lo que estaba en curso. Otro inicio pudo terminarla antes.
      await settleSignIns();
      const again = usable(await unitOfWork.run(({ accounts }) => accounts.linkGoogle(person)));
      if (again?.id !== known.id) throw new ApiError('request_in_progress');
    }

    const opened = await trace.external(() => auth.openGoogleSession({ idToken, nonce }));
    if (known && opened?.accountId !== known.id) {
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
      accountClaimed: isClaimed,
    };
    return unitOfWork.run(async ({ accounts, idempotency }) => {
      // Junto con la respuesta: si algo falla, la toma sigue pendiente y el reintento la avisa.
      await accounts.finishGoogle(person.sub);
      if (!known) await saveAccount(idempotency, claimed, accountId);
      return finish(idempotency, { status: 201, body: JSON.stringify(response) });
    });
  });
}

type LinkResult = Awaited<ReturnType<AccountRepository['linkGoogle']>>;

/** La cuenta vinculada, si la hay. Se llama con la transacción ya confirmada. */
function usable(found: LinkResult): LinkedAccount | undefined {
  if (!found || 'id' in found) return found;
  throw new ApiError(found.state === 'blocked' ? 'forbidden' : 'request_in_progress');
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

/** Vincula Google a la cuenta de ese correo, si la hay. Una toma queda en la auditoría. */
async function linkAccount(
  unitOfWork: UnitOfWork,
  { person, claimed, device }: LinkRequest,
  { requestId }: RequestTrace,
): Promise<LinkedAccount | undefined> {
  const result = await unitOfWork.run(async (repositories) => {
    const { accounts, idempotency, audit } = repositories;
    const found = await accounts.linkGoogle(person);
    // Un rechazo se devuelve: lanzarlo aquí desharía el permiso que la base anuló.
    if (!found || !('id' in found)) return found;
    // Antes de actuar a su nombre: después, la llave no se ve.
    await saveAccount(idempotency, claimed, found.id);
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
  return usable(result);
}
