import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendRegistration } from './registration-api.ts';

const REQUEST_ID = '0b6f4c1e-6f0a-4f3e-9d3b-2c5d8a7e1f00';
const response = {
  session: {
    access_token: 'a',
    refresh_token: 'r',
    expires_in: 3600,
    expires_at: 1_800_000_000,
    token_type: 'bearer',
  },
  accountId: REQUEST_ID,
  email: 'ana@correo.com',
  emailVerified: false,
};

describe('HU-CUE-001 · Envío a la API', () => {
  const request = vi.fn<typeof fetch>();
  const send = () => sendRegistration('{"a":1}', 'llave');

  beforeEach(() => {
    vi.stubGlobal('fetch', request);
    vi.stubEnv('VITE_API_URL', 'https://api.example/functions/v1/api');
  });
  afterEach(() => {
    request.mockReset();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('manda el cuerpo tal cual, con la llave y la región', async () => {
    request.mockResolvedValue(
      Response.json(response, { status: 201, headers: { 'x-request-id': REQUEST_ID } }),
    );
    await expect(send()).resolves.toEqual({ kind: 'created', response, requestId: REQUEST_ID });
    expect(request).toHaveBeenCalledWith(
      'https://api.example/functions/v1/api/registrations',
      expect.objectContaining({
        method: 'POST',
        body: '{"a":1}',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': 'llave',
          'x-region': 'sa-east-1',
        },
      }),
    );
  });

  it('entrega el error de la API', async () => {
    const error = { error: 'rate_limited', request_id: REQUEST_ID, retryAfter: 120 };
    request.mockResolvedValue(Response.json(error, { status: 429 }));
    await expect(send()).resolves.toEqual({ kind: 'rejected', error });
  });

  it.each([
    ['un éxito sin sesión', Response.json({ ok: true }, { status: 201 })],
    ['un código desconocido', Response.json({ error: 'otro' }, { status: 500 })],
    ['una página HTML', new Response('<h1>502</h1>', { status: 502 })],
  ])('no confía en %s', async (_name, answer) => {
    request.mockResolvedValue(answer);
    await expect(send()).resolves.toEqual({ kind: 'unreadable' });
  });

  it('sin red avisa que no hubo respuesta', async () => {
    request.mockRejectedValue(new TypeError('sin red'));
    await expect(send()).resolves.toEqual({ kind: 'unreachable' });
  });
});
