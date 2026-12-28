import type { SignInFailures } from '@katinails/domain';
import { SESSION_COMMAND } from '../application/create-session.ts';
import { createSecrets } from '../secrets.ts';
import { newAccount, SECOND_MS } from './email-verification-setup.ts';
import { form, SECRET_KEY, setUp } from './registration-setup.ts';

export const EMAIL = 'ana.perez@gmail.com';
export const IP = '10.1.1.1';
export const WRONG = { password: 'otra contraseña mal' };

/** Una cuenta registrada y lo necesario para entrar con ella. */
export async function startSignIn() {
  const setup = setUp();
  const { accountId } = await newAccount(setup);
  const { unitOfWork, auth, post } = setup;
  const secrets = createSecrets(SECRET_KEY);

  /** Inicia sesión con la contraseña correcta, si `changes` no dice otra cosa. */
  const enter = (
    changes: object = {},
    { ip = IP, key = crypto.randomUUID() }: { ip?: string; key?: string } = {},
  ) =>
    post(
      '/sessions',
      {
        email: EMAIL,
        password: form.password,
        keepSession: false,
        turnstileToken: `ficha-${key}`,
        ...changes,
      },
      { key, headers: { 'CF-Connecting-IP': ip } },
    );

  const buckets = {
    ip: await secrets.bucket(SESSION_COMMAND, 'ip', IP),
    email: await secrets.bucket(SESSION_COMMAND, 'email', EMAIL),
  };
  /** Los contadores de `IP` y de `EMAIL`. */
  const counters = () => {
    const { [buckets.ip]: ip, [buckets.email]: email } = unitOfWork.state.signInFailures;
    return { ip, email };
  };
  /** Un contador con su último fallo hace esos segundos. */
  const failed = (failures: number, secondsAgo: number): SignInFailures => ({
    failures,
    lastFailedAt: new Date(unitOfWork.now - secondsAgo * SECOND_MS),
  });
  const setCounters = (initial: { ip?: SignInFailures; email?: SignInFailures }) => {
    unitOfWork.state.signInFailures = {
      ...(initial.ip && { [buckets.ip]: initial.ip }),
      ...(initial.email && { [buckets.email]: initial.email }),
    };
  };
  /** Veces que se le pidió una sesión a Auth con una contraseña. */
  let authCalls = 0;
  const openSession = auth.openSession.bind(auth);
  auth.openSession = (credentials) => {
    authCalls += 1;
    return openSession(credentials);
  };

  return { ...setup, accountId, enter, counters, failed, setCounters, authCalls: () => authCalls };
}
