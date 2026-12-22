import { describe, expect, it } from 'vitest';
import { pickLocale } from './locale.ts';

describe('HU-CUE-001 · Idioma del navegador', () => {
  it.each([
    [['pt-BR', 'en'], 'pt'],
    [['fr', 'en-US'], 'en'],
    [['ES-bo'], 'es'],
    [['fr', 'de'], 'es'],
    [[null, undefined, ''], 'es'],
    [[], 'es'],
  ])('con %j elige %s', (preferred, expected) => {
    expect(pickLocale(preferred, ['es', 'en', 'pt'])).toBe(expected);
  });

  it('no elige un idioma que aún no tiene textos', () => {
    expect(pickLocale(['en-US'], ['es'])).toBe('es');
  });
});
