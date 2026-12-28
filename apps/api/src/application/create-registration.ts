import type { Registration, RegistrationResponse } from '@katinails/contracts';
import { normalizeEmailForDuplicates } from '@katinails/domain';
import type { EmailCodes } from '../email-codes.ts';
import { ApiError } from '../errors.ts';
import type { Device, UnitOfWork } from '../ports/repositories.ts';
import type { AuthGateway, CaptchaVerifier, NewUser } from '../ports/services.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { Secrets } from '../secrets.ts';
import { type Claimed, type CommandResponse, LostClaimError, runOnce } from './idempotency.ts';
import { issueCode } from './issue-code.ts';
import { LEGAL_VERSION } from './legal-version.ts';
import { consumeOrReject, PUBLIC_COMMAND_LIMITS } from './usage-limits.ts';

export const REGISTRATION_COMMAND = 'create_registration';
const DELETE_ATTEMPTS = 2;

export interface RegistrationDependencies {
  unitOfWork: UnitOfWork;
  auth: AuthGateway;
  captcha: CaptchaVerifier;
  secrets: Secrets;
  codes: EmailCodes;
}

export interface RegistrationRequest {
  form: Registration;
  key: string;
  body: string;
  ip: string;
  device: Device;
  channel: 'web' | 'android';
}

/** Crea la cuenta y devuelve su sesión, una sola vez por llave. */
export async function createRegistration(
  dependencies: RegistrationDependencies,
  request: RegistrationRequest,
  trace: RequestTrace,
): Promise<CommandResponse> {
  const { form, key, body, ip } = request;
  const bucket = await dependencies.secrets.bucket(REGISTRATION_COMMAND, 'ip_attempts', ip);
  const limits = [{ bucket, limit: PUBLIC_COMMAND_LIMITS.ipAttempts }];
  const command = { command: REGISTRATION_COMMAND, key, body, limits };
  return runOnce(dependencies, command, trace, async (claimed, finish) => {
    // Con la cuenta ya creada por un intento anterior, solo falta la sesión.
    const accountId =
      claimed.resourceId ?? (await openAccount(dependencies, request, trace, claimed));
    const { email, password } = form;
    const session = await trace.external(() => dependencies.auth.signIn({ email, password }));
    const response: RegistrationResponse = { session, accountId, email, emailVerified: false };
    return dependencies.unitOfWork.run(({ idempotency }) =>
      finish(idempotency, { status: 201, body: JSON.stringify(response) }),
    );
  });
}

async function openAccount(
  dependencies: RegistrationDependencies,
  request: RegistrationRequest,
  trace: RequestTrace,
  claimed: Claimed,
): Promise<string> {
  const { auth, captcha, secrets } = dependencies;
  const { email, password, turnstileToken } = request.form;
  if (!(await trace.external(() => captcha.verify(turnstileToken, request.key)))) {
    throw new ApiError('captcha_failed');
  }
  const emailNormalized = normalizeEmailForDuplicates(email);
  await rejectDuplicate(dependencies, request.ip, emailNormalized);

  const keyMark = await secrets.keyMark(REGISTRATION_COMMAND, request.key);
  // El id lo elige la API: si Auth no llega a responder, igual se sabe qué borrar.
  const user = { id: crypto.randomUUID(), email, password, keyMark };
  // Si el correo ya lo tiene una usuaria creada por esta misma llave, se sigue con ella.
  let accountId: string = user.id;
  try {
    accountId = await createUser(dependencies, user, trace);
    await saveAccount(dependencies, request, trace, { accountId, emailNormalized, claimed });
  } catch (error) {
    await trace.external(() => deleteUser(auth, accountId, trace));
    throw error;
  }
  return accountId;
}

async function rejectDuplicate(
  { unitOfWork, secrets }: RegistrationDependencies,
  ip: string,
  emailNormalized: string,
): Promise<void> {
  const ipBucket = await secrets.bucket(REGISTRATION_COMMAND, 'ip', ip);
  const emailBucket = await secrets.bucket(REGISTRATION_COMMAND, 'email', emailNormalized);
  const isTaken = await unitOfWork.run(async (repositories) => {
    // Siempre en este orden: así dos solicitudes no se esperan una a la otra.
    await consumeOrReject(repositories, ipBucket, PUBLIC_COMMAND_LIMITS.ip);
    await consumeOrReject(repositories, emailBucket, PUBLIC_COMMAND_LIMITS.email);
    return repositories.accounts.isEmailTaken(emailNormalized);
  });
  // Fuera de la transacción: el intento queda contado aunque haya un duplicado.
  if (isTaken) throw new ApiError('email_taken');
}

/**
 * Crea la usuaria y devuelve su id. Si el correo lo tiene un registro que quedó a medias: si es de
 * esta misma llave, sigue con esa usuaria; si es de otra y puede seguir vivo, pide esperar; si ya no
 * vuelve, lo borra y repite una vez.
 */
async function createUser(
  { auth, unitOfWork }: RegistrationDependencies,
  user: NewUser,
  trace: RequestTrace,
): Promise<string> {
  const create = () => trace.external(() => auth.createUser(user));
  try {
    await create();
    return user.id;
  } catch (error) {
    if (!(error instanceof ApiError && error.code === 'email_taken')) throw error;
    const orphan = await unitOfWork.run(({ accounts }) =>
      accounts.findOrphan(user.email, user.keyMark),
    );
    if (orphan === null) throw error;
    if (orphan.state === 'own') return orphan.id;
    if (orphan.state === 'in_progress') throw new ApiError('request_in_progress');
    await trace.external(() => auth.deleteUser(orphan.id));
    await create();
    return user.id;
  }
}

async function saveAccount(
  { unitOfWork, codes }: RegistrationDependencies,
  { form, device, channel }: RegistrationRequest,
  { requestId }: RequestTrace,
  account: { accountId: string; emailNormalized: string; claimed: Claimed },
): Promise<void> {
  const { accountId, emailNormalized, claimed } = account;
  await unitOfWork.run(async (repositories) => {
    const { idempotency, accounts, audit } = repositories;
    // Antes de actuar como la clienta: la llave no tiene dueña y después ya no se ve.
    if (!(await idempotency.saveResource(claimed, accountId))) throw new LostClaimError();
    await repositories.actAsClient(accountId);
    await accounts.create({
      accountId,
      form,
      emailNormalized,
      legalVersion: LEGAL_VERSION,
      device,
    });
    const { email, locale } = form;
    await issueCode(repositories, codes, 'email_verification', { accountId, email, locale });
    await audit.record({
      action: 'account_registered',
      entityType: 'account',
      entityId: accountId,
      requestId,
      device,
      details: { channel },
    });
  });
}

async function deleteUser(auth: AuthGateway, id: string, trace: RequestTrace): Promise<void> {
  for (let attempt = 1; attempt <= DELETE_ATTEMPTS; attempt += 1) {
    try {
      await auth.deleteUser(id);
      return;
    } catch (error) {
      if (attempt === DELETE_ATTEMPTS) trace.fail('delete_user', error);
    }
  }
}
