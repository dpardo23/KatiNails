import type { ApiErrorCode } from '@katinails/contracts';
import i18next from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import { es } from '../../i18n/es.ts';
import { type Notice, noticeOf, noticeText } from './notice.ts';

describe('HU-CUE-003 · Mensajes de un inicio de sesión rechazado', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'es',
      resources: { es: { translation: es } },
      interpolation: { prefix: '{', suffix: '}', escapeValue: false },
    });
  });

  it.each([
    [120, 120],
    [undefined, 60],
  ])('HU-CUE-003 · rate_limited con %j s espera %i s', (retryAfter, seconds) => {
    expect(noticeOf({ error: 'rate_limited', request_id: 'abc123', retryAfter })).toMatchObject({
      kind: 'rate_limited',
      wait: { seconds },
    });
  });

  const failed = 'No pudimos iniciar tu sesión. Intenta de nuevo. Código: abc123';
  it.each<[ApiErrorCode, string]>([
    ['invalid_credentials', 'Correo o contraseña incorrectos'],
    ['captcha_failed', 'No pudimos comprobar que no eres un robot. Intenta de nuevo'],
    [
      'validation_failed',
      'No pudimos aceptar los datos. Revísalos e intenta de nuevo. Código: abc123',
    ],
    ['internal_error', failed],
    ['request_in_progress', failed],
    ['idempotency_key_reused', failed],
  ])('HU-CUE-003 · %s dice "%s"', (error, text) => {
    const notice = noticeOf({ error, request_id: 'abc123' });
    expect(notice.kind === 'rate_limited' ? '' : noticeText(notice, i18next.t)).toBe(text);
  });

  it.each<[Exclude<Notice, { kind: 'rate_limited' }>, string]>([
    [{ kind: 'failed' }, 'No pudimos iniciar tu sesión. Intenta de nuevo.'],
    [{ kind: 'unreachable' }, es.errors.unreachable],
    [{ kind: 'captcha_unavailable' }, es.errors.captchaUnavailable],
  ])('HU-CUE-003 · %j dice "%s"', (notice, text) => {
    expect(noticeText(notice, i18next.t)).toBe(text);
  });
});
