// cspell:ignore enm
import { afterEach, describe, expect, test, vi } from 'vitest';
import { chooseLocale, detectLocale, formatTime } from './locale.ts';

describe('HU-GEN-007 · idioma de la app', () => {
  test.each([
    ['pt-BR', 'pt'],
    ['pt', 'pt'],
    ['PT-pt', 'pt'],
    ['en-US', 'en'],
    ['en', 'en'],
    ['es-BO', 'es'],
    ['fr-FR', 'es'],
    ['de', 'es'],
    ['', 'es'],
    [undefined, 'es'],
    // Idioma enm (inglés medio): empieza con "en", pero es otro idioma.
    ['enm', 'es'],
  ])('HU-GEN-007 · Detección por el navegador: %j elige %s', (browserLanguage, expected) => {
    expect(detectLocale(browserLanguage)).toBe(expected);
  });

  test('HU-GEN-007 · Preferencia guardada: con sesión manda el idioma de la cuenta', () => {
    expect(chooseLocale({ accountLocale: 'es' })).toBe('es');
    expect(chooseLocale({ accountLocale: 'pt' })).toBe('pt');
  });

  test.each([
    ['en', 'es-BO', 'en'],
    ['es', 'pt-BR', 'es'],
    [null, 'pt-BR', 'pt'],
    ['fr', 'en-US', 'en'],
    ['pt-BR', 'en-US', 'en'],
    [null, undefined, 'es'],
  ])(
    'HU-GEN-007 · Elección de una visitante: guardado %j y navegador %j, elige %s',
    (savedLocale, browserLanguage, expected) => {
      expect(chooseLocale({ savedLocale, browserLanguage })).toBe(expected);
    },
  );
});

describe('HU-GEN-007 · hora de La Paz', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test.each(['es', 'en', 'pt'] as const)(
    'HU-GEN-007 · Las fechas no cambian de zona con el idioma: %s',
    (locale) => {
      for (const machineZone of ['UTC', 'Asia/Tokyo', 'America/La_Paz']) {
        vi.stubEnv('TZ', machineZone);
        expect(formatTime(new Date('2026-12-28T14:00:00Z'), locale)).toBe('10:00');
        expect(formatTime(new Date('2026-12-28T19:00:00Z'), locale)).toBe('15:00');
        expect(formatTime(new Date('2026-12-28T13:05:00Z'), locale)).toBe('09:05');
        expect(formatTime(new Date('2026-12-28T04:30:00Z'), locale)).toBe('00:30');
      }
    },
  );
});
