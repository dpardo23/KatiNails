import i18next from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import { en } from '../i18n/en.ts';
import { es } from '../i18n/es.ts';
import { pt } from '../i18n/pt.ts';
import { countdownText, retryText } from './retry-text.ts';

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

  it.each([
    [1, '1 s'],
    [30, '30 s'],
    [59, '59 s'],
    [60, '1 min'],
    [61, '2 min'],
    [120, '2 min'],
  ])('HU-CUE-003 · la cuenta en pantalla: %s s son %s', (seconds, wait) => {
    expect(countdownText(i18next.t, seconds)).toBe(`Intenta de nuevo en ${wait}`);
  });

  it('en los otros idiomas', () => {
    expect(retryText(i18next.getFixedT('en'), 86_400)).toBe('Try again in 24 h');
    expect(retryText(i18next.getFixedT('pt'), 86_400)).toBe('Tente de novo em 24 h');
  });
});
