// cspell:ignore jwks
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import { createSessionVerifier } from '../adapters/supabase-auth/session-verifier.ts';
import { APP_ORIGIN, setUp } from '../testing/registration-setup.ts';

const SUPABASE_URL = 'http://auth.test';
const ISSUER = 'http://publica.test/auth/v1';
const { privateKey, publicKey } = await generateKeyPair('ES256');
const foreign = await generateKeyPair('ES256');
const publicKeys = {
  keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'ES256', use: 'sig' }],
};

const now = Math.floor(Date.now() / 1000);
const claims = {
  iss: ISSUER,
  aud: 'authenticated',
  exp: now + 3600,
  sub: '3f0c8a52-6d0f-4a53-9a55-0d5b1c1f7a10',
  role: 'authenticated',
  user_role: 'client',
  aal: 'aal1',
};

/** Token firmado. Un dato `undefined` no va en el token. */
const sign = (
  changes: Record<string, unknown> = {},
  key: Parameters<SignJWT['sign']>[0] = privateKey,
  header: { alg: string; kid?: string } = { alg: 'ES256', kid: 'k1' },
) => new SignJWT({ ...claims, ...changes }).setProtectedHeader(header).sign(key);

const respondKeys = () => Promise.resolve(Response.json(publicKeys));

function api(fetchKeys: () => Promise<Response> = respondKeys) {
  const request = vi.fn<typeof fetch>(fetchKeys);
  const sessions = createSessionVerifier({
    supabaseUrl: SUPABASE_URL,
    issuer: ISSUER,
    fetch: request,
  });
  const setup = setUp({ sessions });
  const transactions = vi.fn();
  setup.unitOfWork.before = transactions;
  /** Llama a un comando que no existe: un 404 dice que la sesión pasó. */
  async function call(authorization?: string, headers: Record<string, string> = {}) {
    const res = await setup.app.request('/api/comando', {
      method: 'POST',
      headers: { ...(authorization === undefined ? {} : { authorization }), ...headers },
      body: '{}',
    });
    const body: unknown = await res.json();
    return { status: res.status, body, requestId: res.headers.get('x-request-id') };
  }
  return { ...setup, call, request, transactions };
}

describe('HU-GEN-001 · sesión', () => {
  it.each([
    ['firmado con otra llave', () => sign({}, foreign.privateKey)],
    ['con HS256', () => sign({}, new Uint8Array(32), { alg: 'HS256', kid: 'k1' })],
    ['con una llave desconocida', () => sign({}, privateKey, { alg: 'ES256', kid: 'otra' })],
    ['sin vencimiento', () => sign({ exp: undefined })],
    ['de otro emisor', () => sign({ iss: `${SUPABASE_URL}/auth/v1` })],
    ['para otra audiencia', () => sign({ aud: 'otra' })],
    ['sin sub', () => sign({ sub: undefined })],
    ['con un sub que no es un UUID', () => sign({ sub: 'ana' })],
    ['con otro role', () => sign({ role: 'service_role' })],
    ['que no es un JWT', () => Promise.resolve('sb_publishable_x')],
  ])('HU-GEN-001 · token %s: 401 y sin transacción', async (_case, token) => {
    const { call, transactions, reports } = api();
    const { status, body, requestId } = await call(`Bearer ${await token()}`);
    expect(status).toBe(401);
    expect(body).toStrictEqual({ error: 'unauthorized', request_id: requestId });
    expect(transactions).not.toHaveBeenCalled();
    expect(reports).toEqual([]);
  });

  it('HU-GEN-001 · dos llaves públicas y un token sin kid: 401, no una falla interna', async () => {
    const second = { ...(await exportJWK(foreign.publicKey)), kid: 'k2', alg: 'ES256', use: 'sig' };
    const keys = { keys: [...publicKeys.keys, second] };
    const { call, reports } = api(() => Promise.resolve(Response.json(keys)));
    const token = await sign({}, privateKey, { alg: 'ES256' });
    expect(await call(`Bearer ${token}`)).toMatchObject({
      status: 401,
      body: { error: 'unauthorized' },
    });
    expect(reports).toEqual([]);
  });

  it('HU-GEN-001 · sin encabezado, o con otro esquema: 401 sin pedir las llaves', async () => {
    const { call, request } = api();
    for (const header of [undefined, '', 'Bearer', `Basic ${await sign()}`, await sign()]) {
      expect(await call(header)).toMatchObject({ status: 401, body: { error: 'unauthorized' } });
    }
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ['clienta con aal1', { user_role: 'client' }, 404, 'not_found'],
    ['empleada con aal1', { user_role: 'employee' }, 403, 'mfa_required'],
    ['empleada sin aal', { user_role: 'employee', aal: undefined }, 403, 'mfa_required'],
    ['empleada con aal2', { user_role: 'employee', aal: 'aal2' }, 404, 'not_found'],
    ['admin con aal1', { user_role: 'admin' }, 403, 'mfa_required'],
    ['admin con aal2', { user_role: 'admin', aal: 'aal2' }, 404, 'not_found'],
    ['respaldo', { user_role: 'backup', aal: 'aal2' }, 403, 'forbidden'],
    ['sin rol', { user_role: undefined, aal: 'aal2' }, 403, 'forbidden'],
    ['rol desconocido', { user_role: 'Admin', aal: 'aal2' }, 403, 'forbidden'],
  ])('HU-GEN-001 · %s', async (_case, changes, status, error) => {
    const { call, transactions } = api();
    const reply = await call(`Bearer ${await sign(changes)}`);
    expect(reply.status).toBe(status);
    expect(reply.body).toStrictEqual({ error, request_id: reply.requestId });
    expect(transactions).not.toHaveBeenCalled();
  });

  it('HU-GEN-001 · el encabezado x-user-role no cambia nada', async () => {
    const { call } = api();
    const client = await call(`Bearer ${await sign()}`, { 'x-user-role': 'admin' });
    expect(client.status).toBe(404);
    const employee = `Bearer ${await sign({ user_role: 'employee' })}`;
    expect((await call(employee, { 'x-user-role': 'client' })).status).toBe(403);
  });

  it('HU-GEN-001 · las llaves se piden una vez y a Supabase Auth', async () => {
    const { call, request } = api();
    const token = await sign();
    await call(`Bearer ${token}`);
    await call(`Bearer ${token}`);
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`,
    ]);
  });

  it.each([
    ['sin red', () => Promise.reject(new TypeError('secreto en la red'))],
    ['tiempo agotado', () => Promise.reject(new DOMException('secreto', 'TimeoutError'))],
    ['responde 503', () => Promise.resolve(new Response('secreto', { status: 503 }))],
    ['no es JSON', () => Promise.resolve(new Response('secreto'))],
    ['JSON sin llaves', () => Promise.resolve(Response.json({ message: 'secreto' }))],
  ])('HU-GEN-001 · llaves públicas caídas (%s): falla interna, no 401', async (_case, keys) => {
    const { call, reports, lines } = api(keys);
    const { status, body, requestId } = await call(`Bearer ${await sign()}`);
    expect(status).toBe(500);
    expect(body).toStrictEqual({ error: 'internal_error', request_id: requestId });
    expect(reports[0]?.failures).toEqual([
      { stage: 'request', name: 'ServiceError', code: 'auth:jwks_unavailable' },
    ]);
    expect(lines.join()).not.toContain('secreto');
  });
});

describe('HU-CUE-004 · token vencido', () => {
  const expired = { exp: now - 60 };

  it('HU-CUE-004 · vencido y válido en todo lo demás: session_expired y sin transacción', async () => {
    const { call, transactions, reports } = api();
    const { status, body, requestId } = await call(`Bearer ${await sign(expired)}`);
    expect(status).toBe(401);
    expect(body).toStrictEqual({ error: 'session_expired', request_id: requestId });
    expect(transactions).not.toHaveBeenCalled();
    expect(reports).toEqual([]);
  });

  it.each([
    ['firmado con otra llave', () => sign(expired, foreign.privateKey)],
    ['con HS256', () => sign(expired, new Uint8Array(32), { alg: 'HS256', kid: 'k1' })],
    ['de otro emisor', () => sign({ ...expired, iss: `${SUPABASE_URL}/auth/v1` })],
    ['para otra audiencia', () => sign({ ...expired, aud: 'otra' })],
    ['con otro role', () => sign({ ...expired, role: 'service_role' })],
    ['sin sub', () => sign({ ...expired, sub: undefined })],
    ['con un sub que no es un UUID', () => sign({ ...expired, sub: 'ana' })],
  ])('HU-CUE-004 · vencido y %s: unauthorized', async (_case, token) => {
    const { call, transactions } = api();
    const { status, body, requestId } = await call(`Bearer ${await token()}`);
    expect(status).toBe(401);
    expect(body).toStrictEqual({ error: 'unauthorized', request_id: requestId });
    expect(transactions).not.toHaveBeenCalled();
  });

  it('HU-CUE-004 · vigente: la sesión pasa', async () => {
    const { call } = api();
    expect(await call(`Bearer ${await sign()}`)).toMatchObject({
      status: 404,
      body: { error: 'not_found' },
    });
  });

  it('HU-CUE-004 · una ruta pública no mira el token vencido', async () => {
    const { app, request } = api();
    const headers = { Authorization: `Bearer ${await sign(expired)}` };
    expect((await app.request('/api/health', { headers })).status).toBe(200);
    expect(request).not.toHaveBeenCalled();
  });
});

describe('HU-GEN-001 · rutas públicas', () => {
  it('HU-GEN-001 · salud, registro y consulta previa de CORS no piden sesión', async () => {
    const { app, submit, request } = api();
    expect((await app.request('/api/health')).status).toBe(200);
    expect((await app.request('/api/health', { method: 'HEAD' })).status).toBe(200);
    expect((await submit()).status).toBe(201);
    const headers = { Origin: APP_ORIGIN, 'Access-Control-Request-Method': 'POST' };
    expect((await app.request('/api/comando', { method: 'OPTIONS', headers })).status).toBe(204);
    expect(request).not.toHaveBeenCalled();
  });

  it('HU-CUE-005 · continuar con Google no pide sesión', async () => {
    const { post, request } = api();
    const reply = await post('/sessions/google', {});
    expect(reply.body).toMatchObject({ error: 'validation_failed' });
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ['GET', '/api/registrations'],
    ['POST', '/api/health'],
    ['GET', '/api/registrations/'],
    ['GET', '/api/nueva'],
  ])('HU-GEN-001 · %s %s exige sesión', async (method, path) => {
    const { app } = api();
    // Una ruta agregada después de armar la app también queda cubierta.
    app.get('/nueva', (c) => c.json({}));
    expect((await app.request(path, { method })).status).toBe(401);
  });
});
