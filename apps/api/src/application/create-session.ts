import type { SignIn, SignInResponse } from '@katinails/contracts';
import { failuresAfter, type SignInFailures, signInWaitSeconds } from '@katinails/domain';
import { ApiError } from '../errors.ts';
import type { SignInBuckets, UnitOfWork } from '../ports/repositories.ts';
import type { AuthGateway, CaptchaVerifier } from '../ports/services.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { Secrets } from '../secrets.ts';
import { type CommandResponse, LostClaimError, runOnce } from './idempotency.ts';
import { SESSION_LIMITS } from './usage-limits.ts';

export const SESSION_COMMAND = 'create_session';

export interface SessionDependencies {
  unitOfWork: UnitOfWork;
  auth: AuthGateway;
  captcha: CaptchaVerifier;
  secrets: Secrets;
}

export interface SessionRequest {
  form: SignIn;
  key: string;
  body: string;
  ip: string;
}

/** Un contador antes y después de contar este intento. */
interface CountedAttempt {
  previous: SignInFailures | undefined;
  counted: SignInFailures;
}
type Attempt = Record<keyof SignInBuckets, CountedAttempt>;

export const signInBuckets = async (
  secrets: Secrets,
  ip: string,
  email: string,
): Promise<SignInBuckets> => ({
  ip: await secrets.bucket(SESSION_COMMAND, 'ip', ip),
  email: await secrets.bucket(SESSION_COMMAND, 'email', email),
});

/** Inicia sesión con correo y contraseña. */
export async function createSession(
  dependencies: SessionDependencies,
  { form, key, body, ip }: SessionRequest,
  trace: RequestTrace,
): Promise<CommandResponse> {
  const { unitOfWork, auth, captcha, secrets } = dependencies;
  const { email, password, turnstileToken } = form;
  const buckets = await signInBuckets(secrets, ip, email);
  // Tope por IP antes del captcha, además de las esperas tras los fallos (RNF-ABU-001).
  const ipAttempts = await secrets.bucket(SESSION_COMMAND, 'ip_attempts', ip);
  const limits = [{ bucket: ipAttempts, limit: SESSION_LIMITS.ip }];
  const command = { command: SESSION_COMMAND, key, body, limits };
  return runOnce(dependencies, command, trace, async (claimed, finish) => {
    // También si la llave ya entró una vez: una sesión nueva pide todo de nuevo.
    if (!(await trace.external(() => captcha.verify(turnstileToken, key)))) {
      throw new ApiError('captcha_failed');
    }
    const attempt = await countAttempt(unitOfWork, buckets);
    try {
      const { accountId, session } = await trace.external(() =>
        auth.openSession({ email, password }),
      );
      // Aparte: a nombre de la cuenta, la llave de idempotencia no se ve.
      const emailVerified = await unitOfWork.run(async (repositories) => {
        await repositories.actAsClient(accountId);
        return repositories.accounts.isEmailVerified(accountId);
      });
      const response: SignInResponse = { session, accountId, email, emailVerified };
      return await unitOfWork.run(async ({ idempotency, signInFailures }) => {
        const current = await signInFailures.lock(buckets);
        // El de la IP no vuelve a cero: con una cuenta propia se podría seguir probando otras.
        await signInFailures.save(buckets.ip, withoutAttempt(current.ip, attempt.ip));
        await signInFailures.save(buckets.email, undefined);
        // Con la cuenta anotada, la sesión guardada se entrega solo durante 5 minutos.
        if (!(await idempotency.saveResource(claimed, accountId))) throw new LostClaimError();
        return finish(idempotency, { status: 201, body: JSON.stringify(response) });
      });
    } catch (error) {
      const isWrongPassword = error instanceof ApiError && error.code === 'invalid_credentials';
      if (!isWrongPassword) await undoAttempt(unitOfWork, buckets, attempt, trace);
      throw error;
    }
  });
}

/**
 * Cuenta el intento como fallo antes de revisar la contraseña: así varias solicitudes a la vez no
 * prueban más contraseñas que una tras otra. Con una espera vigente la rechaza y no cuenta nada.
 */
function countAttempt(unitOfWork: UnitOfWork, buckets: SignInBuckets): Promise<Attempt> {
  return unitOfWork.run(async ({ signInFailures }) => {
    const { now, ip, email } = await signInFailures.lock(buckets);
    const retryAfter = Math.max(signInWaitSeconds(ip, now), signInWaitSeconds(email, now));
    if (retryAfter > 0) throw new ApiError('rate_limited', { retryAfter });

    const attempt: Attempt = {
      ip: { previous: ip, counted: failuresAfter(ip, now) },
      email: { previous: email, counted: failuresAfter(email, now) },
    };
    await signInFailures.save(buckets.ip, attempt.ip.counted);
    await signInFailures.save(buckets.email, attempt.email.counted);
    // Al final: nada espera con filas ajenas tomadas.
    await signInFailures.deleteExpired();
    return attempt;
  });
}

/** El contador actual sin ese intento. Los fallos que otros sumaron después se conservan. */
function withoutAttempt(
  current: SignInFailures | undefined,
  { previous, counted }: CountedAttempt,
): SignInFailures | undefined {
  // Sin fila o con una hora anterior: ese intento ya no está contado.
  if (!current || current.lastFailedAt < counted.lastFailedAt) return current;
  const isLatest =
    current.failures === counted.failures &&
    current.lastFailedAt.getTime() === counted.lastFailedAt.getTime();
  if (isLatest) return previous;
  return current.failures > 1 ? { ...current, failures: current.failures - 1 } : undefined;
}

/** La falla no fue de la contraseña: el intento no cuenta. Nunca falla. */
async function undoAttempt(
  unitOfWork: UnitOfWork,
  buckets: SignInBuckets,
  attempt: Attempt,
  trace: RequestTrace,
): Promise<void> {
  try {
    await unitOfWork.run(async ({ signInFailures }) => {
      const { ip, email } = await signInFailures.lock(buckets);
      await signInFailures.save(buckets.ip, withoutAttempt(ip, attempt.ip));
      await signInFailures.save(buckets.email, withoutAttempt(email, attempt.email));
    });
  } catch (failure) {
    trace.fail('undo_sign_in_failure', failure);
  }
}
