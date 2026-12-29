import type { ApiErrorCode } from '@katinails/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveLocale } from './locale-api.ts';

const readAccessToken = vi.hoisted(() => vi.fn<() => Promise<string | undefined>>());
const renewAccessToken = vi.hoisted(() => vi.fn<() => Promise<string | undefined>>());
vi.mock('../lib/session.ts', () => ({ readAccessToken, renewAccessToken }));

const REQUEST_ID = '0b6f4c1e-6f0a-4f3e-9d3b-2c5d8a7e1f00';
const tokenOf = (sub: string) => `a.${btoa(JSON.stringify({ sub, user_role: 'client' }))}.c`;

describe('HU-GEN-007 · Guardar el idioma en la cuenta', () => {
  const request = vi.fn<typeof fetch>();
  const save = () => saveLocale('lucia', 'en', 'llave');
  const answer = (status: number, body: object) => {
    request.mockResolvedValue(Response.json(body, { status }));
  };

  beforeEach(() => {
    vi.stubGlobal('fetch', request);
    vi.stubEnv('VITE_API_URL', 'https://api.example');
    readAccessToken.mockResolvedValue(tokenOf('lucia'));
  });
  afterEach(() => {
    request.mockReset();
    renewAccessToken.mockReset();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('HU-GEN-007 · envía solo el idioma, con PUT y la llave', async () => {
    answer(200, { locale: 'en' });
    await expect(save()).resolves.toEqual({ kind: 'saved' });
    const [url, init] = request.mock.calls[0] ?? [];
    expect(url).toBe('https://api.example/account/locale');
    expect(init).toMatchObject({ method: 'PUT', body: '{"locale":"en"}' });
    expect(new Headers(init?.headers).get('idempotency-key')).toBe('llave');
  });

  it.each([
    ['sin sesión', undefined],
    ['con la sesión de otra cuenta', tokenOf('ana')],
  ])('HU-GEN-007 · %s no llama a la API', async (_case, token) => {
    readAccessToken.mockResolvedValue(token);
    await expect(save()).resolves.toEqual({ kind: 'signed_out' });
    expect(request).not.toHaveBeenCalled();
  });

  it.each<[ApiErrorCode, boolean]>([
    ['internal_error', false],
    ['request_in_progress', false],
    ['validation_failed', true],
    ['idempotency_key_reused', true],
    // El token venció: la sesión puede renovarse, así que lo elegido no se pierde.
    ['session_expired', false],
    ['unauthorized', false],
  ])('HU-GEN-007 · %s trae el código de soporte; definitivo: %s', async (error, isFinal) => {
    answer(500, { error, request_id: REQUEST_ID });
    const problem = { kind: 'failed', requestId: REQUEST_ID };
    await expect(save()).resolves.toEqual({ kind: 'unsaved', isFinal, problem });
  });

  it('HU-CUE-004 · con la sesión vencida, la renueva y lo guarda', async () => {
    renewAccessToken.mockResolvedValue(tokenOf('lucia'));
    request
      .mockResolvedValueOnce(
        Response.json({ error: 'session_expired', request_id: REQUEST_ID }, { status: 401 }),
      )
      .mockResolvedValueOnce(Response.json({ locale: 'en' }));
    await expect(save()).resolves.toEqual({ kind: 'saved' });
  });

  it('HU-GEN-007 · con muchos intentos trae la espera', async () => {
    answer(429, { error: 'rate_limited', request_id: REQUEST_ID, retryAfter: 120 });
    const problem = { kind: 'rate_limited', seconds: 120 };
    await expect(save()).resolves.toEqual({ kind: 'unsaved', isFinal: true, problem });
  });

  it('HU-GEN-007 · sin respuesta no hay código y se repite la llave', async () => {
    const unsaved = { kind: 'unsaved', isFinal: false, problem: { kind: 'failed' } };
    request.mockRejectedValue(new Error('sin red'));
    await expect(save()).resolves.toEqual(unsaved);
    readAccessToken.mockRejectedValue(new Error('sin red'));
    await expect(save()).resolves.toEqual(unsaved);
  });
});
