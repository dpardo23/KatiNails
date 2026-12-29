import type { ApiErrorCode } from '@katinails/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isFinalRejection, isSessionOver, sendCommand } from './api.ts';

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
    // La API no llegó a mirar la llave: un envío anterior con ella pudo quedar hecho.
    ['session_expired', false],
    ['unauthorized', false],
    ['invalid_credentials', true],
  ])('%s: %s', (error, isFinal) => {
    const outcome = { kind: 'rejected', error: { error, request_id: REQUEST_ID } };
    expect(isFinalRejection(outcome)).toBe(isFinal);
  });

  it('una falla de red no es un rechazo', () => {
    expect(isFinalRejection({ kind: 'unreachable' })).toBe(false);
  });
});

describe('HU-CUE-004 · Rechazos que piden entrar de nuevo', () => {
  it.each<[ApiErrorCode, boolean]>([
    ['session_expired', true],
    ['unauthorized', true],
    ['forbidden', false],
    ['internal_error', false],
  ])('HU-CUE-004 · %s: %s', (error, isOver) => {
    const outcome = { kind: 'rejected', error: { error, request_id: REQUEST_ID } };
    expect(isSessionOver(outcome)).toBe(isOver);
  });

  it('HU-CUE-004 · sin respuesta de la API, la sesión sigue', () => {
    expect(isSessionOver({ kind: 'unreachable' })).toBe(false);
  });
});
