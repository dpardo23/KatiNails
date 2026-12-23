import { describe, expect, it } from 'vitest';
import type { FieldName } from './form-values.ts';
import { nextPending, parseStep, problemIn } from './steps.ts';

const wrong = (...names: FieldName[]) =>
  Object.fromEntries(names.map((name) => [name, { problem: 'field_rejected', details: [] }]));

describe('HU-CUE-001 · Una pregunta por pantalla', () => {
  it('avanza al siguiente paso que tiene algo pendiente', () => {
    const empty = wrong('firstNames', 'lastNames', 'email', 'password', 'ageDeclaration');
    expect(nextPending(empty)).toBe('name');
    expect(nextPending(empty, 'name')).toBe('email');
    expect(nextPending(empty, 'password')).toBe('finish');
  });

  it('al corregir un dato vuelve directo al final si lo demás está bien', () => {
    expect(nextPending({}, 'name')).toBe('finish');
    expect(nextPending(wrong('password'), 'name')).toBe('password');
  });

  it('dice qué campo del paso falta corregir', () => {
    expect(problemIn('name', wrong('lastNames', 'email'))).toBe('lastNames');
    expect(problemIn('name', wrong('email'))).toBeUndefined();
  });

  it('un paso desconocido en la dirección no cuenta', () => {
    expect(parseStep('email')).toBe('email');
    expect(parseStep('otro')).toBeUndefined();
    expect(parseStep(2)).toBeUndefined();
  });
});
