import type { Registration, RegistrationResponse } from '@katinails/contracts';
import { normalizeEmailForDuplicates, registrationEvents } from '@katinails/domain';
import { ApiError } from '../errors.ts';
import type { Device, UnitOfWork } from '../ports/repositories.ts';
import type { AuthGateway, CaptchaVerifier } from '../ports/services.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { Secrets } from '../secrets.ts';
import { type Claimed, type CommandResponse, LostClaimError, runOnce } from './idempotency.ts';
import { LEGAL_VERSION } from './legal-version.ts';
import { consumeOrReject, PUBLIC_COMMAND_LIMITS } from './usage-limits.ts';

export const REGISTRATION_COMMAND = 'create_registration';
const DELETE_ATTEMPTS = 2;

export interface RegistrationDependencies {
  unitOfWork: UnitOfWork;
  auth: AuthGateway;
  captcha: CaptchaVerifier;
  secrets: Secrets;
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
export function createRegistration(
  dependencies: RegistrationDependencies,
  request: RegistrationRequest,
  trace: RequestTrace,
): Promise<CommandResponse> {
  const { form, key, body, ip } = request;
  const command = {
    command: REGISTRATION_COMMAND,
    key,
    body,
    ip,
    ipLimit: PUBLIC_COMMAND_LIMITS.ip,
  };
  return runOnce(dependencies, command, trace, async (claimed) => {
    // Con la cuenta ya creada por un intento anterior, solo falta la sesión.
    const accountId =
      claimed.resourceId ?? (await openAccount(dependencies, request, trace, claimed));
    const { email, password } = form;
    const session = await trace.external(() => dependencies.auth.signIn({ email, password }));
    const response: RegistrationResponse = { session, accountId, email, emailVerified: false };
    return { status: 201, body: JSON.stringify(response) };
  });
}

async function openAccount(
  dependencies: RegistrationDependencies,
  request: RegistrationRequest,
  trace: RequestTrace,
  claimed: Claimed,
): Promise<string> {
  const { auth, captcha } = dependencies;
  const { email, password, phone, turnstileToken } = request.form;
  if (!(await trace.external(() => captcha.verify(turnstileToken)))) {
    throw new ApiError('captcha_failed');
  }
  const emailNormalized = normalizeEmailForDuplicates(email);
  await rejectDuplicates(dependencies, emailNormalized, phone);

  // El id lo elige la API: si Auth no llega a responder, igual se sabe qué borrar.
  const accountId = crypto.randomUUID();
  try {
    await trace.external(() => auth.createUser({ id: accountId, email, password }));
    await saveAccount(dependencies, request, trace, { accountId, emailNormalized, claimed });
  } catch (error) {
    await trace.external(() => deleteUser(auth, accountId, trace));
    throw error;
  }
  return accountId;
}

async function rejectDuplicates(
  { unitOfWork, secrets }: RegistrationDependencies,
  emailNormalized: string,
  phone: string,
): Promise<void> {
  const bucket = await secrets.bucket(REGISTRATION_COMMAND, 'email', emailNormalized);
  const { emailTaken, phoneTaken } = await unitOfWork.run(async (repositories) => {
    await consumeOrReject(repositories, bucket, PUBLIC_COMMAND_LIMITS.email);
    return repositories.accounts.findConflicts(emailNormalized, phone);
  });
  // Fuera de la transacción: el intento queda contado aunque haya un duplicado.
  if (emailTaken) throw new ApiError('email_taken');
  if (phoneTaken) throw new ApiError('phone_taken');
}

async function saveAccount(
  { unitOfWork }: RegistrationDependencies,
  { form, device, channel }: RegistrationRequest,
  { requestId }: RequestTrace,
  account: { accountId: string; emailNormalized: string; claimed: Claimed },
): Promise<void> {
  const { accountId, emailNormalized, claimed } = account;
  await unitOfWork.run(async (repositories) => {
    const { idempotency, accounts, outbox, audit } = repositories;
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
    await outbox.publish(registrationEvents({ accountId, email: form.email, locale: form.locale }));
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
