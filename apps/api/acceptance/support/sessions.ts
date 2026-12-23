import { createHmac, createPublicKey, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { publicKeys, signIn, verifySecondFactor } from './auth.ts';
import { setRole } from './database.ts';
import { runLocal } from './local-cli.ts';
import { newForm, postCommand, register } from './registration.ts';

type JsonObject = Record<string, unknown>;

// No existe a propósito: la barrera cubre toda ruta no pública, y un 404 dice que la sesión pasó.
const PROTECTED_PATH = '/acceptance-session-check';

/** Llama a un comando con ese token. Si no se indica otra cosa, con una llave nueva. */
export function callCommand(
  token: string,
  { key = randomUUID(), headers = {} }: { key?: string; headers?: Record<string, string> } = {},
) {
  return postCommand(
    PROTECTED_PATH,
    {},
    { 'Idempotency-Key': key, Authorization: `Bearer ${token}`, ...headers },
  );
}

/** Cuenta nueva con ese rol (`null`: sin rol). El rol entra al token al iniciar sesión. */
async function newAccount(role: string | null) {
  const form = newForm();
  const { accountId } = await register(form);
  if (role !== 'client') await setRole(accountId, role);
  return form;
}

/** Sesión `aal1` de una cuenta nueva con ese rol (`null`: sin rol). */
export async function newSession(role: string | null): Promise<string> {
  return signIn(await newAccount(role));
}

/** Sesiones de una cuenta nueva del personal con su segundo factor verificado. */
export async function newStaffSessions(role: string): Promise<{ aal1: string; aal2: string }> {
  const account = await newAccount(role);
  const aal2 = await verifySecondFactor(await signIn(account));
  // Verificar el factor cierra las sesiones `aal1` anteriores: esta es una nueva.
  const aal1 = await signIn(account);
  for (const [level, token] of Object.entries({ aal1, aal2 })) {
    if (readClaims(token)['aal'] !== level) throw new Error(`La sesión no tiene ${level}.`);
  }
  return { aal1, aal2 };
}

function readPart(token: string, index: 0 | 1): JsonObject {
  const part = token.split('.')[index] ?? '';
  return JSON.parse(Buffer.from(part, 'base64url').toString()) as JsonObject;
}

/** Datos que lleva un token, sin verificar su firma. */
export const readClaims = (token: string) => readPart(token, 1);

/** Copia de un token, con otros datos si se indican, firmada con la llave local verdadera. */
export async function signWithLocalKey(token: string, changes: JsonObject = {}): Promise<string> {
  const payload = JSON.stringify({ ...readClaims(token), ...changes });
  const args = ['gen', 'bearer-jwt', '--role', 'authenticated', '--payload', payload];
  const { stdout } = await runLocal('supabase', [...args, '--agent', 'no']);
  const signed = stdout.split('\n').find((line) => line.startsWith('eyJ'));
  if (signed === undefined) throw new Error('La CLI no devolvió un token.');
  return signed.trim();
}

function assemble(header: JsonObject, claims: JsonObject, signer: (input: string) => Buffer) {
  const input = [header, claims]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .join('.');
  return `${input}.${signer(input).toString('base64url')}`;
}

/** Copia de un token, con el mismo `kid` y los mismos datos, firmada con una llave ajena. */
export function signWithForeignKey(token: string): string {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return assemble(readPart(token, 0), readClaims(token), (input) =>
    sign('sha256', Buffer.from(input), { key: privateKey, dsaEncoding: 'ieee-p1363' }),
  );
}

/** Copia de un token firmada con `HS256`, con la llave pública como secreto compartido. */
export async function signWithHs256(token: string): Promise<string> {
  const header = readPart(token, 0);
  const jwk = (await publicKeys()).find(({ kid }) => kid === header['kid']);
  if (!jwk) throw new Error('La llave del token no está entre las públicas.');
  const secret = createPublicKey({ key: jwk, format: 'jwk' }).export({
    type: 'spki',
    format: 'pem',
  });
  return assemble({ ...header, alg: 'HS256' }, readClaims(token), (input) =>
    createHmac('sha256', secret).update(input).digest(),
  );
}
