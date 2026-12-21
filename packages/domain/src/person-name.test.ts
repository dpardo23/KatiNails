import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { hasLastName, isValidName, normalizeName } from './person-name.ts';

describe('HU-CUE-001 · nombres y apellidos', () => {
  test('HU-CUE-001 · el nombre se guarda sin espacios sobrantes y con tildes compuestas', () => {
    expect(normalizeName('  Ana   Mari\u0301a ')).toBe('Ana Mar\u00eda');
  });

  test('HU-CUE-001 · normalizar un nombre dos veces da el mismo resultado', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (value) => {
        const once = normalizeName(value);
        expect(normalizeName(once)).toBe(once);
      }),
    );
  });

  test.each(['María José', 'Ñusta', 'Nun\u0303ez', ' Ana ', 'a'.repeat(50), '𐐀'.repeat(50)])(
    'HU-CUE-001 · "%s" es un nombre válido',
    (value) => {
      expect(isValidName(value)).toBe(true);
    },
  );

  test.each(['', '   ', 'Ana2', '2Ana', 'Ana_María', '<b>Ana</b>', "D'Ana", 'a'.repeat(51)])(
    'HU-CUE-001 · "%s" no es un nombre válido',
    (value) => {
      expect(isValidName(value)).toBe(false);
    },
  );

  test.each([
    ['Pérez', 'Rojas', true],
    ['Pérez', '', true],
    ['', 'Rojas', true],
    ['', '', false],
    ['  ', ' ', false],
  ])('HU-CUE-001 · apellidos "%s" y "%s": alcanza = %s', (paternal, maternal, expected) => {
    expect(hasLastName(paternal, maternal)).toBe(expected);
  });
});
