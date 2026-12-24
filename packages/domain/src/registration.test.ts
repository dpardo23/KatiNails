import { describe, expect, test } from 'vitest';
import { AGE_DECLARATIONS, LOCALES } from './registration.ts';

describe('HU-CUE-001 · registro', () => {
  test('HU-CUE-001 · valores permitidos de edad e idioma', () => {
    expect(AGE_DECLARATIONS).toEqual(['adult', 'minor_14_18']);
    expect(LOCALES).toEqual(['es', 'en', 'pt']);
  });
});
