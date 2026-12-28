// cspell:ignore gotrue jwks
import { createHmac } from 'node:crypto';
import { runLocal } from './local-cli.ts';

interface LocalStatus {
  API_URL: string;
  PUBLISHABLE_KEY: string;
}

let status: Promise<LocalStatus> | undefined;

// La llave de prueba de Cloudflare acepta este token.
const CAPTCHA = { captcha_token: 'XXXX.DUMMY.TOKEN.XXXX' };

// Las llaves locales se leen una sola vez y nunca se imprimen.
export function localStatus(): Promise<LocalStatus> {
  status ??= runLocal('supabase', ['status', '-o', 'json']).then(
    ({ stdout }) => JSON.parse(stdout) as LocalStatus,
  );
  return status;
}

/** Usuaria a la que pertenece un token, según Supabase Auth. */
export async function authUser(accessToken: string): Promise<{ status: number; id?: string }> {
  const { API_URL, PUBLISHABLE_KEY } = await localStatus();
  const res = await fetch(`${API_URL}/auth/v1/user`, {
    headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${accessToken}` },
  });
  const { id } = (await res.json()) as { id?: string };
  return { status: res.status, ...(id === undefined ? {} : { id }) };
}

/** Solicitud a Supabase Auth que debe salir bien. El error nunca lleva lo que Auth respondió. */
async function authRequest<T>(path: string, body?: object, accessToken?: string): Promise<T> {
  const { API_URL, PUBLISHABLE_KEY } = await localStatus();
  const res = await fetch(`${API_URL}/auth/v1${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      apikey: PUBLISHABLE_KEY,
      'Content-Type': 'application/json',
      ...(accessToken === undefined ? {} : { Authorization: `Bearer ${accessToken}` }),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`Supabase Auth respondió ${String(res.status)} en ${path}.`);
  return (await res.json()) as T;
}

/** Inicia sesión con correo y contraseña (`aal1`). Devuelve el token de acceso. */
export async function signIn(credentials: { email: string; password: string }): Promise<string> {
  const { email, password } = credentials;
  const { access_token } = await authRequest<{ access_token: string }>(
    '/token?grant_type=password',
    { email, password, gotrue_meta_security: CAPTCHA },
  );
  return access_token;
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Código de la app de autenticación en este momento (RFC 6238: SHA-1, 30 segundos, 6 cifras). */
function totpCode(secret: string): string {
  const bits = Array.from(secret, (char) => BASE32.indexOf(char).toString(2).padStart(5, '0'));
  const bytes = bits.join('').match(/.{8}/g) ?? [];
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac('sha1', Buffer.from(bytes.map((byte) => Number.parseInt(byte, 2))))
    .update(counter)
    .digest();
  const offset = digest.readUInt8(digest.length - 1) & 0xf;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** Activa y verifica un segundo factor. Devuelve el token de la sesión, ya con `aal2`. */
export async function verifySecondFactor(accessToken: string): Promise<string> {
  const factor = await authRequest<{ id: string; totp: { secret: string } }>(
    '/factors',
    { factor_type: 'totp' },
    accessToken,
  );
  const path = `/factors/${factor.id}`;
  const challenge = await authRequest<{ id: string }>(`${path}/challenge`, {}, accessToken);
  const { access_token } = await authRequest<{ access_token: string }>(
    `${path}/verify`,
    { challenge_id: challenge.id, code: totpCode(factor.totp.secret) },
    accessToken,
  );
  return access_token;
}

/** Llaves públicas con las que se verifican los tokens. */
export async function publicKeys(): Promise<(JsonWebKey & { kid: string })[]> {
  const { keys } = await authRequest<{ keys: (JsonWebKey & { kid: string })[] }>(
    '/.well-known/jwks.json',
  );
  return keys;
}
