import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { ageSignInFailures, readSignIns } from './database.ts';
import {
  expectError,
  newForm,
  postCommand,
  type register,
  safeText,
  uniqueIp,
} from './registration.ts';

type Account = Awaited<ReturnType<typeof register>>;
type Reply = Awaited<ReturnType<typeof enter>>;

// La contraseña de todas las cuentas de prueba y la ficha que acepta Turnstile.
const { password: PASSWORD, turnstileToken } = newForm();
export const WRONG = { password: 'otra contraseña mal' };

/**
 * Inicia sesión por la API con la contraseña correcta, si `changes` no dice otra cosa. Agrega entre
 * qué momentos, en ms, la API recibió la solicitud.
 */
export async function enter(email: string, changes: object = {}, ip = uniqueIp()) {
  const body = { email, password: PASSWORD, keepSession: false, turnstileToken, ...changes };
  const before = performance.now();
  const reply = await postCommand('/sessions', body, {
    'Idempotency-Key': randomUUID(),
    'X-Forwarded-For': ip,
    'CF-Connecting-IP': ip,
  });
  return { ...reply, before, after: performance.now() };
}

/** Entra a esa cuenta. La respuesta tiene la forma de un registro, sin ninguna clave de más. */
export function expectEntered(reply: Reply, account: Account, emailVerified = false): string {
  expect(reply.status, safeText(reply)).toBe(201);
  const { accountId, email } = account;
  // La sesión se compara solo por sus claves: si la prueba falla, los tokens no se imprimen.
  const { session, ...rest } = reply.body as Account;
  expect(rest).toStrictEqual({ accountId, email, emailVerified });
  expect(Object.keys(session).sort()).toEqual(Object.keys(account.session).sort());
  return session.access_token;
}

export function expectInvalidCredentials(reply: Reply): void {
  expectError(reply, 401, 'invalid_credentials');
}

/** Corre `action` y comprueba que la cuenta no tiene sesiones nuevas ni otra fecha de inicio. */
export async function expectNoSignIn({ accountId }: Account, action: () => Promise<void>) {
  const before = await readSignIns(accountId);
  await action();
  expect(await readSignIns(accountId)).toEqual(before);
}

// Más que la espera más larga (900 s) y menos que la hora que borra el contador.
const PAST_ANY_WAIT = 901;

/** Falla esas veces seguidas con un correo, cada una desde otra IP. Devuelve el último fallo. */
export async function failTimes(email: string, times: number): Promise<Reply> {
  let last = await enter(email, WRONG);
  expectInvalidCredentials(last);
  for (let count = 2; count <= times; count += 1) {
    // Desde el quinto fallo hay espera: antes del siguiente tiene que pasar.
    if (count > 5) await ageSignInFailures(PAST_ANY_WAIT);
    last = await enter(email, WRONG);
    expectInvalidCredentials(last);
  }
  return last;
}

/**
 * La respuesta es la espera, menos el tiempo que pasó desde el último fallo: el real, entre los dos
 * momentos posibles, más los segundos simulados en `aged`. Se redondea hacia arriba.
 */
export function expectWait(reply: Reply, lastFailure: Reply, wait: number, aged = 0): void {
  const retryAfter = expect.any(Number) as unknown;
  expectError(reply, 429, 'rate_limited', { retryAfter });
  const left = (elapsedMs: number) => Math.ceil(wait - aged - elapsedMs / 1000);
  const { retryAfter: seconds } = reply.body as { retryAfter: number };
  expect(Number.isInteger(seconds)).toBe(true);
  expect(seconds).toBeGreaterThanOrEqual(left(reply.after - lastFailure.before));
  expect(seconds).toBeLessThanOrEqual(left(reply.before - lastFailure.after));
}
