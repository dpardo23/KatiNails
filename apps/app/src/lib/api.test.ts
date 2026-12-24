import type { ApiErrorCode } from '@katinails/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isFinalRejection, retryMinutes, sendCommand } from './api.ts';

const REQUEST_ID = '0b6f4c1e-6f0a-4f3e-9d3b-2c5d8a7e1f00';

describe('HU-CUE-002 · Comando con sesión', () => {
  const request = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', request);
    vi.stubEnv('VITE_API_URL', 'https://api.example');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('manda el token de la sesión', async () => {
    request.mockResolvedValue(Response.json({}));
    const schema = { safeParse: () => ({ success: true, data: 'ok' }) as const };
    const outcome = await sendCommand({
      path: '/x',
      body: '{}',
      key: 'llave',
      accessToken: 'token',
      schema,
    });
    expect(outcome).toEqual({ kind: 'done', response: 'ok', requestId: null });
    expect(new Headers(request.mock.calls[0]?.[1]?.headers).get('authorization')).toBe(
      'Bearer token',
    );
  });
});

describe('HU-CUE-002 · Qué rechazos cierran un envío', () => {
  it.each<[ApiErrorCode, boolean]>([
    ['code_invalid', true],
    ['rate_limited', true],
    ['internal_error', false],
    ['request_in_progress', false],
  ])('%s: %s', (error, isFinal) => {
    const outcome = { kind: 'rejected', error: { error, request_id: REQUEST_ID } };
    expect(isFinalRejection(outcome)).toBe(isFinal);
  });

  it('una falla de red no es un rechazo', () => {
    expect(isFinalRejection({ kind: 'unreachable' })).toBe(false);
  });
});

it('HU-CUE-002 · 900 s de espera son 15 min', () => {
  expect(retryMinutes(900)).toBe(15);
});
