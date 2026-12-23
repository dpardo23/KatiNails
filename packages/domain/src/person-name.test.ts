import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { findNameProblem, forbiddenNameCharacters, normalizeName } from './person-name.ts';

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

  test('HU-CUE-001 · el apóstrofo curvo del teléfono se guarda recto', () => {
    expect(normalizeName('D\u2019Angelo')).toBe("D'Angelo");
  });

  test.each([
    'María José',
    'Ñusta',
    'Nun\u0303ez',
    ' Ana ',
    'Ana-María',
    "D'Angelo",
    'D\u2019Angelo',
    'a'.repeat(50),
    '𐐀'.repeat(50),
  ])('HU-CUE-001 · "%s" es un nombre válido', (value) => {
    expect(findNameProblem(value, 50)).toBeNull();
  });

  test.each([
    ['', 'required'],
    ['   ', 'required'],
    ['Ana2', 'digits'],
    ['2Ana', 'digits'],
    ['Ana_2', 'digits'],
    ['Ana_María', 'symbols'],
    ['<b>Ana</b>', 'symbols'],
    ['Ana 🌙', 'symbols'],
    ['\u3164', 'required'],
    ['-Ana', 'separators'],
    ['Ana-', 'separators'],
    ["Ana'", 'separators'],
    ['Ana--María', 'separators'],
    ['Ana - María', 'separators'],
    ['-', 'separators'],
    ['a'.repeat(51), 'too_long'],
  ])('HU-CUE-001 · el problema de "%s" es %s', (value, problem) => {
    expect(findNameProblem(value, 50)).toBe(problem);
  });

  test('HU-CUE-001 · lo que no se ve se quita solo, sin culpar a la persona', () => {
    expect(normalizeName('Ana\u200b \u3164')).toBe('Ana');
    expect(forbiddenNameCharacters('Ana \u2764\ufe0f').symbols).toEqual(['\u2764']);
  });

  test('HU-CUE-001 · dice qué caracteres sobran, sin repetirlos', () => {
    expect(forbiddenNameCharacters("Ana-22 D'1_@_")).toEqual({
      digits: ['2', '1'],
      symbols: ['_', '@'],
    });
    expect(forbiddenNameCharacters('Ana')).toEqual({ digits: [], symbols: [] });
  });
});
