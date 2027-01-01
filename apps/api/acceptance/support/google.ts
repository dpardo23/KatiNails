// cspell:ignore googleusercontent
import { createHash, randomInt, randomUUID, sign } from 'node:crypto';
import { expect, inject } from 'vitest';
import { postCommand, type register, safeText, uniqueIp } from './registration.ts';

type Reply = Awaited<ReturnType<typeof postCommand>>;
type Session = Awaited<ReturnType<typeof register>>['session'];

/** El identificador de Katinails en Google, solo en local. */
const GOOGLE_CLIENT_ID = 'katinails-local.apps.googleusercontent.com';

/** Una persona con cuenta de Google: su `sub` no cambia nunca. */
export const newGoogle = (email: string) => ({
  sub: `1${Array.from({ length: 20 }, () => randomInt(10)).join('')}`,
  email,
  name: 'Ana María Pérez Rojas',
  picture: `https://lh3.googleusercontent.com/a/${randomUUID()}`,
});

type Google = ReturnType<typeof newGoogle>;

const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url');

/** Token de Google para esa persona, con otros datos si se indican, y su `nonce` en claro. */
export function googleToken(google: Google, changes: object = {}) {
  const { kid, privateKey } = inject('googleSigner');
  const nonce = randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: 'https://accounts.google.com',
    aud: GOOGLE_CLIENT_ID,
    ...google,
    email_verified: true,
    given_name: 'Ana María',
    family_name: 'Pérez Rojas',
    iat: now,
    exp: now + 3600,
    // Google recibe el resumen; la API, el valor en claro.
    nonce: createHash('sha256').update(nonce).digest('hex'),
    ...changes,
  };
  const input = `${encode({ alg: 'RS256', typ: 'JWT', kid })}.${encode(claims)}`;
  const signature = sign('sha256', Buffer.from(input), privateKey).toString('base64url');
  return { idToken: `${input}.${signature}`, nonce };
}

/** Entra por la API con un token de Google. Si no se indica otro, con uno nuevo y válido. */
export function enterWithGoogle(google: Google, token = googleToken(google)): Promise<Reply> {
  const ip = uniqueIp();
  return postCommand(
    '/sessions/google',
    { ...token, keepSession: false },
    { 'Idempotency-Key': randomUUID(), 'X-Forwarded-For': ip, 'CF-Connecting-IP': ip },
  );
}

const SESSION_KEYS = ['access_token', 'expires_at', 'expires_in', 'refresh_token', 'token_type'];

interface Expected {
  accountId: string;
  email: string;
  needsOnboarding: boolean;
  accountClaimed: boolean;
}

/** Entró con Google a esa cuenta, y la respuesta no trae ninguna clave de más. Da la sesión. */
export function expectGoogleEntered(reply: Reply, expected: Expected): Session {
  expect(reply.status, safeText(reply)).toBe(201);
  // La sesión se compara aparte y solo por sus claves: si la prueba falla, los tokens no se imprimen.
  const { session, ...rest } = reply.body as { session: Session };
  expect(rest).toStrictEqual({ ...expected, emailVerified: true });
  expect(Object.keys(session).sort()).toEqual(SESSION_KEYS);
  return session;
}

/** Entró con Google a una cuenta nueva, que reemplaza a la que nadie verificó. */
export function expectRestarted(reply: Reply, previous: { accountId: string; email: string }) {
  const session = expectGoogleEntered(reply, {
    accountId: expect.any(String) as string,
    email: previous.email,
    needsOnboarding: true,
    accountClaimed: true,
  });
  const { accountId } = reply.body as { accountId: string };
  expect(accountId).not.toBe(previous.accountId);
  return { accountId, email: previous.email, session };
}
