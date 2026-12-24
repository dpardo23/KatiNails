import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { readAccount, setCodeAge } from './database.ts';
import { readMail } from './mailbox.ts';
import { expectError, newForm, postCommand, register, uniqueIp } from './registration.ts';

type Account = Awaited<ReturnType<typeof register>>;
type Reply = Awaited<ReturnType<typeof postCommand>>;

const GROUP_SIZE = 5;

/** Repite una tarea en grupos pequeños, para no saturar la API local. */
export async function inGroups<T>(count: number, task: (index: number) => Promise<T>) {
  const results: T[] = [];
  while (results.length < count) {
    const start = results.length;
    const size = Math.min(GROUP_SIZE, count - start);
    results.push(...(await Promise.all(Array.from({ length: size }, (_, i) => task(start + i)))));
  }
  return results;
}

/** Una cuenta nueva, sin verificar, por cada nombre. */
export async function newAccounts<Name extends string>(names: readonly Name[]) {
  const accounts = await inGroups(names.length, () => register(newForm()));
  return Object.fromEntries(names.map((name, i) => [name, accounts[i]])) as Record<Name, Account>;
}

function send(path: string, account: Account | null, body: object, key: string): Promise<Reply> {
  const ip = uniqueIp();
  return postCommand(path, body, {
    'Idempotency-Key': key,
    'X-Forwarded-For': ip,
    'CF-Connecting-IP': ip,
    ...(account ? { Authorization: `Bearer ${account.session.access_token}` } : {}),
  });
}

/** Envía un código para verificar el correo. Sin cuenta, va sin sesión. */
export const verify = (account: Account | null, body: object, key: string = randomUUID()) =>
  send('/email-verifications', account, body, key);

/** Pide un código nuevo. Sin cuenta, va sin sesión. */
export const requestCode = (account: Account | null, body: object = {}) =>
  send('/email-verification-codes', account, body, randomUUID());

/** El correo del registro, con su código enviado hace esos segundos. */
export async function sentCode({ accountId, email }: Account, seconds = 120) {
  await setCodeAge(accountId, seconds);
  return readMail(email);
}

/** Un código de 6 dígitos distinto del correcto. Cada `step` da uno diferente. */
export const wrongCode = (code: string, step = 1) =>
  String((Number(code) + step) % 1_000_000).padStart(6, '0');

export async function expectVerified(reply: Reply, { accountId }: Account): Promise<void> {
  expect(reply.status, reply.text).toBe(200);
  expect(reply.body).toStrictEqual({ emailVerified: true });
  const { profile } = await readAccount(accountId);
  expect(profile?.['email_verified_at']).toEqual(expect.any(String));
}

export async function expectUnverified({ accountId }: Account): Promise<void> {
  expect((await readAccount(accountId)).profile).toMatchObject({ email_verified_at: null });
}

export function expectCodeSent(reply: Reply): void {
  expect(reply.status, reply.text).toBe(202);
  expect(reply.body).toStrictEqual({});
}

export function expectCodeInvalid(reply: Reply, attemptsLeft: number): void {
  expectError(reply, 422, 'code_invalid', { attemptsLeft });
}

/** El cuerpo se rechaza. Si la respuesta nombra los campos, es una lista de textos. */
export function expectInvalidBody(reply: Reply): void {
  const { fields } = (reply.body ?? {}) as { fields?: unknown };
  expectError(reply, 400, 'validation_failed', fields === undefined ? {} : { fields });
  if (fields === undefined) return;
  expect(Array.isArray(fields)).toBe(true);
  for (const field of fields as unknown[]) expect(field).toEqual(expect.any(String));
}

/** Envía 4 códigos incorrectos y después el quinto, que anula el código. */
export async function sendFiveWrongCodes(account: Account, code: string): Promise<void> {
  for (const attemptsLeft of [4, 3, 2, 1]) {
    const reply = await verify(account, { code: wrongCode(code, attemptsLeft) });
    expectCodeInvalid(reply, attemptsLeft);
  }
  const fifth = await verify(account, { code: wrongCode(code, 5) });
  expectError(fifth, 410, 'code_attempts_exceeded');
}

/**
 * Pide 5 códigos nuevos, cada uno a más de 60 s del anterior. Devuelve los dos momentos entre los
 * que la API recibió el primero.
 */
export async function requestFiveCodes(account: Account) {
  const times: { before: number; after: number }[] = [];
  for (let count = 1; count <= 5; count += 1) {
    await setCodeAge(account.accountId, 61);
    const before = Date.now();
    expectCodeSent(await requestCode(account));
    times.push({ before, after: Date.now() });
  }
  return times[0] as { before: number; after: number };
}

const AHEAD_MS = 5_000;
// `setTimeout` puede adelantarse un poco: sin este margen, 30 s podrían ser 29,999.
const MARGIN_MS = 50;

/** Pide un código justo cuando el último cumple esos segundos de enviado. */
export async function requestCodeAtAge(account: Account, seconds: number): Promise<Reply> {
  const at = Date.now() + AHEAD_MS;
  await setCodeAge(account.accountId, seconds, new Date(at));
  // Despierta la función: un arranque en frío gastaría el segundo que se mide.
  expectInvalidBody(await verify(account, {}));
  const wait = at + MARGIN_MS - Date.now();
  if (wait <= 0) throw new Error('La preparación tardó más que el margen: el instante ya pasó.');
  await new Promise((resolve) => setTimeout(resolve, wait));
  return requestCode(account);
}
