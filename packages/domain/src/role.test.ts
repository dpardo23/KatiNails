// cspell:ignore superadmin
import { describe, expect, test } from 'vitest';
import { hasRole, parseRole, ROLES } from './role.ts';

describe('HU-GEN-001 · rol único y herencia', () => {
  test('HU-GEN-001 · roles de persona, sin el rol técnico', () => {
    expect(ROLES).toEqual(['client', 'employee', 'admin']);
  });

  test.each([
    ['client', 'client', true],
    ['client', 'employee', false],
    ['client', 'admin', false],
    ['employee', 'client', false],
    ['employee', 'employee', true],
    ['employee', 'admin', false],
    ['admin', 'client', false],
    ['admin', 'employee', true],
    ['admin', 'admin', true],
  ] as const)('HU-GEN-001 · %s para una acción de %s: %s', (role, required, expected) => {
    expect(hasRole(role, required)).toBe(expected);
  });

  test.each(['client', 'employee', 'admin'])('HU-GEN-001 · el claim %s es un rol', (claim) => {
    expect(parseRole(claim)).toBe(claim);
  });

  test.each([
    ['rol técnico', 'backup'],
    ['vacío', ''],
    ['ausente', undefined],
    ['nulo', null],
    ['mayúscula', 'Admin'],
    ['con espacio', 'admin '],
    ['desconocido', 'superadmin'],
    ['arreglo', ['admin']],
    ['número', 0],
    ['heredado constructor', 'constructor'],
    ['heredado toString', 'toString'],
  ])('HU-GEN-001 · claim sin rol válido: %s', (_case, claim) => {
    expect(parseRole(claim)).toBeUndefined();
  });
});
