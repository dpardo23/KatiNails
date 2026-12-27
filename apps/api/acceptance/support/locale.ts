import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { readAccount } from './database.ts';
import { postCommand, type register, uniqueIp } from './registration.ts';

type Account = Awaited<ReturnType<typeof register>>;
type Reply = Awaited<ReturnType<typeof postCommand>>;

/** Guarda el idioma de la cuenta. Sin cuenta, va sin sesión. */
export function saveLocale(
  account: Account | null,
  body: object,
  key: string = randomUUID(),
): Promise<Reply> {
  const ip = uniqueIp();
  const headers = {
    'Idempotency-Key': key,
    'X-Forwarded-For': ip,
    'CF-Connecting-IP': ip,
    ...(account ? { Authorization: `Bearer ${account.session.access_token}` } : {}),
  };
  return postCommand('/account/locale', body, headers, 'PUT');
}

/** La respuesta trae solo el idioma guardado. */
export function expectSaved(reply: Reply, locale: string): void {
  expect(reply.status, reply.text).toBe(200);
  expect(reply.body).toStrictEqual({ locale });
}

/** La cuenta tiene ese idioma en la base. */
export async function expectLocale({ accountId }: Account, locale: string): Promise<void> {
  expect((await readAccount(accountId)).profile).toMatchObject({ locale });
}
