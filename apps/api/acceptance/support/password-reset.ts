import { createHmac, hkdfSync, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { countOutbox, setHitsAge } from './database.ts';
import { runLocal } from './local-cli.ts';
import { readMail } from './mailbox.ts';
import {
  expectError,
  expectRateLimited,
  newForm,
  postCommand,
  type register,
  uniqueIp,
} from './registration.ts';
import { enter } from './sign-in.ts';
import { expectCodeInvalid, expectCodeSent, expectInvalidBody, wrongCode } from './verification.ts';

type Account = Awaited<ReturnType<typeof register>>;
type Reply = Awaited<ReturnType<typeof postCommand>>;
type Mail = Awaited<ReturnType<typeof readMail>>;

// La contraseña de todas las cuentas de prueba y la ficha que acepta Turnstile.
const { password, turnstileToken } = newForm();
export const OLD_PASSWORD = password;
export const NEW_PASSWORD = 'sol de mayo en la plaza';
const SUBJECT = 'Tu código para recuperar la contraseña';

interface LocalStatus {
  API_URL: string;
  PUBLISHABLE_KEY: string;
  SECRET_KEY: string;
}

let status: Promise<LocalStatus> | undefined;

async function readStatus(): Promise<LocalStatus> {
  try {
    const { stdout } = await runLocal('supabase', ['status', '-o', 'json']);
    const values = JSON.parse(stdout) as LocalStatus;
    if (values.SECRET_KEY) return values;
  } catch {
    // El error original cita la salida, que trae las llaves: se reemplaza por el de abajo.
  }
  throw new Error('No se pudo leer SECRET_KEY de Supabase local.');
}

const localStatus = () => (status ??= readStatus());

/**
 * El nombre que la API le da a un contador en la base: HMAC-SHA-256 de sus partes en JSON, con la
 * llave que HKDF deriva de la llave secreta para los límites.
 */
export async function bucketOf(command: string, type: string, value: string): Promise<string> {
  const { SECRET_KEY } = await localStatus();
  const key = hkdfSync('sha256', SECRET_KEY, '', 'katinails/api/rate-limit/v1', 32);
  return createHmac('sha256', Buffer.from(key))
    .update(JSON.stringify([command, type, value]))
    .digest('hex');
}

/** Deja el último código pedido para ese correo como enviado `seconds` antes de `at`. */
export async function setRequestAge(email: string, seconds: number, at?: Date): Promise<void> {
  const types = ['email_wait', 'email'];
  const buckets = types.map((type) => bucketOf('request_password_reset', type, email));
  await setHitsAge(await Promise.all(buckets), seconds, at);
}

function send(path: string, body: object, key: string): Promise<Reply> {
  const ip = uniqueIp();
  return postCommand(path, body, {
    'Idempotency-Key': key,
    'X-Forwarded-For': ip,
    'CF-Connecting-IP': ip,
  });
}

/** Pide el código para recuperar la contraseña. */
export const requestReset = (email: string, changes: object = {}) =>
  send('/password-resets', { email, turnstileToken, ...changes }, randomUUID());

/** Envía el código con la contraseña nueva, si `changes` no dice otra cosa. */
export const confirmReset = (email: string, changes: object, key: string = randomUUID()) =>
  send(
    '/password-resets/confirm',
    { email, password: NEW_PASSWORD, turnstileToken, ...changes },
    key,
  );

export const readResetMail = (email: string, previous?: Mail) => readMail(email, previous, SUBJECT);

/** Pide un código y lee su correo. Con `previous`, pide el segundo pasada la espera de 60 s. */
export async function askCode(email: string, previous?: Mail): Promise<Mail> {
  if (previous) await setRequestAge(email, 61);
  expectCodeSent(await requestReset(email));
  return readResetMail(email, previous);
}

export function expectPasswordChanged(reply: Reply): void {
  expect(reply.status, reply.text).toBe(200);
  expect(reply.text).toBe('{"passwordChanged":true}');
}

/** Pide un código, el segundo si hay `previous`, y cambia la contraseña. Devuelve el código usado. */
export async function recover(email: string, password = NEW_PASSWORD, previous?: Mail) {
  const { code } = await askCode(email, previous);
  expectPasswordChanged(await confirmReset(email, { code, password }));
  return code;
}

/** Envía 4 códigos incorrectos y después el quinto, que anula el código. */
export async function sendFiveWrongCodes(email: string, code: string): Promise<void> {
  for (const attemptsLeft of [4, 3, 2, 1]) {
    const reply = await confirmReset(email, { code: wrongCode(code, attemptsLeft) });
    expectCodeInvalid(reply, attemptsLeft);
  }
  const fifth = await confirmReset(email, { code: wrongCode(code, 5) });
  expectError(fifth, 410, 'code_attempts_exceeded');
}

/** Entra a esa cuenta con esa contraseña. Devuelve la sesión. */
export async function expectEntersWith({ accountId, email }: Account, password: string) {
  const reply = await enter(email, { password });
  expect(reply.status, reply.text).toBe(201);
  expect(reply.body).toMatchObject({ accountId, email });
  return (reply.body as Account).session;
}

/** Corre `action` y comprueba que no dejó ningún aviso para ese correo. */
export async function expectNoMail(email: string, action: () => Promise<void>): Promise<void> {
  const before = await countOutbox(email);
  await action();
  expect(await countOutbox(email)).toBe(before);
}

/** Pide 5 códigos, cada uno a 61 s del anterior, y comprueba que el sexto supera el límite. */
export async function expectSixthLimited(email: string): Promise<void> {
  const start = Date.now();
  for (let count = 1; count <= 5; count += 1) {
    expectCodeSent(await requestReset(email));
    await setRequestAge(email, 61);
  }
  await expectNoMail(email, async () => {
    const reply = await requestReset(email);
    expectRateLimited(reply);
    // El primero ya tiene 5 esperas simuladas de 61 s, más el tiempo real de la prueba.
    const longest = 3600 - 5 * 61;
    const { retryAfter } = reply.body as { retryAfter: number };
    expect(retryAfter).toBeLessThanOrEqual(longest);
    expect(retryAfter).toBeGreaterThanOrEqual(longest - Math.ceil((Date.now() - start) / 1000));
  });
}

const AHEAD_MS = 5_000;
// `setTimeout` puede adelantarse un poco: sin este margen, 30 s podrían ser 29,999.
const MARGIN_MS = 50;

/** Pide un código justo cuando el último cumple esos segundos de enviado. */
export async function requestResetAtAge(email: string, seconds: number): Promise<Reply> {
  const at = Date.now() + AHEAD_MS;
  await setRequestAge(email, seconds, new Date(at));
  // Despierta la función: un arranque en frío gastaría el segundo que se mide.
  expectInvalidBody(await confirmReset(email, {}));
  const wait = at + MARGIN_MS - Date.now();
  if (wait <= 0) throw new Error('La preparación tardó más que el margen: el instante ya pasó.');
  await new Promise((resolve) => setTimeout(resolve, wait));
  return requestReset(email);
}

/** Intenta renovar una sesión. Devuelve el estado y el código de error de Supabase Auth. */
export async function refreshSession(refreshToken: string) {
  const { API_URL, PUBLISHABLE_KEY } = await localStatus();
  const res = await fetch(`${API_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  const { error_code } = (await res.json()) as { error_code?: string };
  return { status: res.status, error: error_code };
}

const ANY_UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;
const ANY_DATE = /\d{4}-\d\d-\d\d[T ][\d:.]+/g;

const ANY_CODE = /(?<![\w.])\d{6}(?!\w)/g;

/** Si un texto trae el código. Un UUID o una fecha pueden traer las mismas 6 cifras por azar. */
export function hasCode(text: string, code: string): boolean {
  const codes = text.replace(ANY_UUID, '').replace(ANY_DATE, '').matchAll(ANY_CODE);
  return Array.from(codes, ([found]) => found).includes(code);
}

/** Mediana de una lista de tiempos. */
function median(times: number[]): number {
  const sorted = times.toSorted((a, b) => a - b);
  const middle = sorted.length / 2;
  const [low = NaN, high = NaN] = [sorted[Math.ceil(middle) - 1], sorted[Math.floor(middle)]];
  return (low + high) / 2;
}

/**
 * Pide un código para cada correo, uno tras otro. Devuelve los cuerpos y la mediana de cada grupo. El
 * orden cambia en cada par: enviar un correo puede demorar la solicitud que sigue.
 */
export async function compareTimes(pairs: (readonly [string, string])[]) {
  const bodies = new Set<string>();
  const measure = async (email: string) => {
    const start = performance.now();
    const reply = await requestReset(email);
    const time = performance.now() - start;
    expectCodeSent(reply);
    bodies.add(reply.text);
    return time;
  };
  const first: number[] = [];
  const second: number[] = [];
  for (const [index, [one, other]] of pairs.entries()) {
    if (index % 2 === 0) first.push(await measure(one));
    second.push(await measure(other));
    if (index % 2 === 1) first.push(await measure(one));
  }
  return { bodies, medians: [median(first), median(second)] as const };
}
