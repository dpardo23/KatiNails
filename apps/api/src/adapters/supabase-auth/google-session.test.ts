import { describe, expect, it, vi } from 'vitest';
import { createAuthGateway } from './auth-gateway.ts';

const respond = (status: number, body: unknown) =>
  vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));

describe('HU-CUE-005 · Supabase Auth', () => {
  const open = (request: typeof fetch) =>
    createAuthGateway({
      supabaseUrl: 'http://auth.test',
      secretKey: 'jwt',
      fetch: request,
    }).openGoogleSession({ idToken: 'a.b.c', nonce: 'en claro' });
  const session = {
    access_token: 'a',
    refresh_token: 'r',
    expires_in: 3600,
    expires_at: 1,
    token_type: 'bearer',
  };

  it('HU-CUE-005 · pide la sesión con el token y el nonce en claro', async () => {
    const request = respond(200, { ...session, user: { id: 'id-1' } });
    expect(await open(request)).toStrictEqual({ accountId: 'id-1', session });
    const [url, init] = request.mock.calls[0] ?? [];
    expect(url).toBe('http://auth.test/auth/v1/token?grant_type=id_token');
    expect(init?.headers).toMatchObject({ apikey: 'jwt' });
    expect(JSON.parse(init?.body as string)).toEqual({
      provider: 'google',
      id_token: 'a.b.c',
      nonce: 'en claro',
    });
  });

  it('HU-CUE-005 · sin permiso de la base, no hay sesión', async () => {
    expect(await open(respond(403, { msg: 'x' }))).toBeUndefined();
  });

  it.each([
    [
      'un rechazo',
      respond(400, { error_code: 'invalid_credentials', msg: 'x' }),
      'auth:sign_in:400',
    ],
    ['sesión sin la usuaria', respond(200, session), 'auth:invalid_session:200'],
    [
      'sin red',
      vi.fn<typeof fetch>(() => Promise.reject(new Error('secreto en la red'))),
      'auth:unreachable',
    ],
  ])('HU-CUE-005 · es una falla del servicio: %s', async (_case, request, message) => {
    await expect(open(request)).rejects.toMatchObject({ name: 'ServiceError', message });
  });
});
