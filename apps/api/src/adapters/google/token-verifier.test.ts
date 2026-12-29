// cspell:ignore googleusercontent jwks
import { exportJWK, exportSPKI, generateKeyPair, importJWK, SignJWT, UnsecuredJWT } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import { sha256Hex } from '../../crypto.ts';
import { createGoogleTokenVerifier } from './token-verifier.ts';

const CLIENT_ID = 'real.apps.googleusercontent.com';
const CERTS_URL = 'https://llaves.test/certs';
const NONCE = 'valor en claro';
const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });
const foreign = await generateKeyPair('RS256');
const jwk = await exportJWK(publicKey);
const publicKeys = { keys: [{ ...jwk, kid: 'g1', alg: 'RS256', use: 'sig' }] };
const rs512Key = await importJWK(await exportJWK(privateKey), 'RS512');
const publicPem = new TextEncoder().encode(await exportSPKI(publicKey));

const now = Math.floor(Date.now() / 1000);
const claims = {
  iss: 'https://accounts.google.com',
  aud: CLIENT_ID,
  exp: now + 3600,
  sub: '110169484474386276334',
  email: 'Ana.Perez@gmail.com',
  email_verified: true,
  nonce: await sha256Hex(NONCE),
};

/** Token firmado. Un dato `undefined` no va en el token. */
const sign = (
  changes: Record<string, unknown> = {},
  key: Parameters<SignJWT['sign']>[0] = privateKey,
  header: { alg: string; kid?: string } = { alg: 'RS256', kid: 'g1' },
) => new SignJWT({ ...claims, ...changes }).setProtectedHeader(header).sign(key);

function start(
  respond: () => Promise<Response> = () => Promise.resolve(Response.json(publicKeys)),
) {
  const request = vi.fn<typeof fetch>(respond);
  const google = createGoogleTokenVerifier({
    clientId: CLIENT_ID,
    certsUrl: CERTS_URL,
    fetch: request,
  });
  return { request, verify: (token: string) => google.verify(token, NONCE) };
}

describe('HU-CUE-005 · token de Google', () => {
  it.each(['https://accounts.google.com', 'accounts.google.com'])(
    'HU-CUE-005 · acepta el emisor %s y lee las llaves una sola vez',
    async (iss) => {
      const { verify, request } = start();
      const identity = { sub: claims.sub, email: claims.email, emailVerified: true };
      expect(await verify(await sign({ iss }))).toStrictEqual(identity);
      expect(await verify(await sign({ iss }))).toStrictEqual(identity);
      expect(request.mock.calls.map(([url]) => url)).toEqual([CERTS_URL]);
    },
  );

  it.each([
    ['firmado con otra llave', () => sign({}, foreign.privateKey)],
    ['con una llave desconocida', () => sign({}, privateKey, { alg: 'RS256', kid: 'otra' })],
    ['sin firma', () => Promise.resolve(new UnsecuredJWT(claims).encode())],
    ['con HS256 y la llave pública', () => sign({}, publicPem, { alg: 'HS256', kid: 'g1' })],
    ['con RS512', () => sign({}, rs512Key, { alg: 'RS512', kid: 'g1' })],
    ['de otro emisor', () => sign({ iss: 'https://accounts.google.com.test' })],
    ['para otra app', () => sign({ aud: 'otra-app' })],
    ['sin audiencia', () => sign({ aud: undefined })],
    ['vencido', () => sign({ exp: now - 60 })],
    ['sin vencimiento', () => sign({ exp: undefined })],
    ['con otro nonce', async () => sign({ nonce: await sha256Hex('otro') })],
    ['con el nonce en claro', () => sign({ nonce: NONCE })],
    ['sin nonce', () => sign({ nonce: undefined })],
    ['sin sub', () => sign({ sub: undefined })],
    ['con sub vacío', () => sign({ sub: '' })],
    ['sin correo', () => sign({ email: undefined })],
    ['con correo vacío', () => sign({ email: ' ' })],
    ['que no es un JWT', () => Promise.resolve('texto')],
  ])('HU-CUE-005 · no vale un token %s', async (_case, token) => {
    expect(await start().verify(await token())).toBeUndefined();
  });

  it.each([false, 'true', 1, undefined])(
    'HU-CUE-005 · email_verified = %j no es un correo verificado',
    async (email_verified) => {
      const identity = await start().verify(await sign({ email_verified }));
      expect(identity).toMatchObject({ emailVerified: false });
    },
  );

  it.each([
    ['sin red', () => Promise.reject(new TypeError('secreto en la red'))],
    ['responde 503', () => Promise.resolve(new Response('secreto', { status: 503 }))],
    ['no es JSON', () => Promise.resolve(new Response('secreto'))],
  ])('HU-CUE-005 · llaves de Google caídas (%s): es una falla', async (_case, respond) => {
    await expect(start(respond).verify(await sign())).rejects.toMatchObject({
      name: 'ServiceError',
      message: 'google:jwks_unavailable',
    });
  });
});
