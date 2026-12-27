import type { ApiErrorCode } from '@katinails/contracts';
import i18next from 'i18next';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en.ts';
import { es } from '../i18n/es.ts';
import { pt } from '../i18n/pt.ts';
import { isFinalRejection, retryText, sendCommand } from './api.ts';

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

describe('HU-CUE-002 · La espera, en minutos u horas', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'es',
      resources: { es: { translation: es }, en: { translation: en }, pt: { translation: pt } },
      interpolation: { prefix: '{', suffix: '}', escapeValue: false },
    });
  });

  it.each([
    [undefined, '1 min'],
    [5, '1 min'],
    [120, '2 min'],
    [121, '3 min'],
    [900, '15 min'],
    [3600, '60 min'],
    [3601, '2 h'],
    [7200, '2 h'],
    [7201, '3 h'],
    [86_400, '24 h'],
  ])('%s s son %s', (seconds, wait) => {
    expect(retryText(i18next.t, seconds)).toBe(`Intenta de nuevo en ${wait}`);
  });

  it('en los otros idiomas', () => {
    expect(retryText(i18next.getFixedT('en'), 86_400)).toBe('Try again in 24 h');
    expect(retryText(i18next.getFixedT('pt'), 86_400)).toBe('Tente de novo em 24 h');
  });
});
