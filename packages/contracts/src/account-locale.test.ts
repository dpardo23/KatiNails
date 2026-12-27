import { describe, expect, it } from 'vitest';
import { parseAccountLocale } from './index.ts';

const invalid = (...fields: string[]) => ({ ok: false, code: 'validation_failed', fields });

describe('HU-GEN-007 · contrato', () => {
  it.each(['es', 'en', 'pt'])('HU-GEN-007 · acepta el idioma %s', (locale) => {
    expect(parseAccountLocale({ locale })).toEqual({ ok: true, data: { locale } });
  });

  it.each([undefined, null, '', 'fr', 'pt-BR', 'ES'])('HU-GEN-007 · rechaza %j', (locale) => {
    expect(parseAccountLocale({ locale })).toEqual(invalid('locale'));
  });

  it('HU-GEN-007 · un campo de más se rechaza', () => {
    expect(parseAccountLocale({ locale: 'en', userId: 'otra' })).toEqual(invalid('userId'));
  });
});
