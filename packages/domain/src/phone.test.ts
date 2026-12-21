import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { isValidPhone, nationalNumber, PHONE_COUNTRIES, toE164 } from './phone.ts';

/** Formas esperadas, escritas aparte del código para que un error en un patrón se note. */
const shapes = [
  { code: 'BO', dialCode: '+591', national: /^[67]\d{7}$/ },
  { code: 'AR', dialCode: '+54', national: /^9\d{10}$/ },
  { code: 'BR', dialCode: '+55', national: /^\d{2}9\d{8}$/ },
  { code: 'CL', dialCode: '+56', national: /^9\d{8}$/ },
  { code: 'PE', dialCode: '+51', national: /^9\d{8}$/ },
  { code: 'PY', dialCode: '+595', national: /^9\d{8}$/ },
  { code: 'UY', dialCode: '+598', national: /^9\d{7}$/ },
  { code: 'CO', dialCode: '+57', national: /^3\d{9}$/ },
  { code: 'EC', dialCode: '+593', national: /^9\d{8}$/ },
  { code: 'MX', dialCode: '+52', national: /^\d{10}$/ },
  { code: 'US', dialCode: '+1', national: /^[2-9]\d{2}[2-9]\d{6}$/ },
  { code: 'ES', dialCode: '+34', national: /^[67]\d{8}$/ },
] as const;

const digit = fc.stringMatching(/^\d$/);

describe('HU-CUE-001 · celular', () => {
  test('HU-CUE-001 · la lista de países empieza por Bolivia y trae sus prefijos', () => {
    expect(PHONE_COUNTRIES.map(({ code, dialCode }) => ({ code, dialCode }))).toEqual(
      shapes.map(({ code, dialCode }) => ({ code, dialCode })),
    );
  });

  test.each(PHONE_COUNTRIES)('HU-CUE-001 · el ejemplo de $code es un celular válido', (country) => {
    expect(toE164(country.code, country.example)).toMatch(country.pattern);
  });

  // Ningún prefijo es el comienzo de otro: un dígito de más o de menos no cae en otro país.
  test.each(shapes)('HU-CUE-001 · el celular de $code exige su largo exacto', (shape) => {
    fc.assert(
      fc.property(fc.stringMatching(shape.national), digit, (national, extra) => {
        const e164 = `${shape.dialCode}${national}`;
        expect(isValidPhone(e164)).toBe(true);
        expect(isValidPhone(`${e164}${extra}`)).toBe(false);
        expect(isValidPhone(e164.slice(0, -1))).toBe(false);
        expect(isValidPhone(`0${e164}`)).toBe(false);
        expect(isValidPhone(e164.slice(1))).toBe(false);
        expect(nationalNumber(e164)).toBe(national);
        expect(toE164(shape.code, national)).toBe(e164);
      }),
    );
  });

  test.each([
    '',
    '71234567',
    '+5917123456',
    '+591712345678',
    '+59151234567',
    '+541123456789',
    '+5511812345678',
    '+56812345678',
    '+51812345678',
    '+595812345678',
    '+59881234567',
    '+572001234567',
    '+593812345678',
    '+11025550123',
    '+12021550123',
    '+34512345678',
    '+591 71234567',
  ])('HU-CUE-001 · "%s" no es un celular válido', (value) => {
    expect(isValidPhone(value)).toBe(false);
  });

  test('HU-CUE-001 · los separadores no llegan al número guardado', () => {
    expect(toE164('AR', ' 9 (11) 2345-67.89 ')).toBe('+5491123456789');
  });

  test('HU-CUE-001 · una letra en el celular no se borra en silencio', () => {
    expect(isValidPhone(toE164('BO', '7123x4567'))).toBe(false);
  });

  test('HU-CUE-001 · un número sin prefijo conocido queda igual', () => {
    expect(nationalNumber('71234567')).toBe('71234567');
  });
});
