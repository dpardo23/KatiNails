import { describe, expect, it } from 'vitest';
import { es } from '../../i18n/es.ts';
import { isFieldProblem, plainText } from './messages.ts';

describe('HU-CUE-001 · Textos de los errores', () => {
  it('dentro de un enlace quita las marcas del enlace', () => {
    expect(plainText(es.errors.emailTaken)).toBe(
      'Este correo ya tiene una cuenta. ¿Quieres iniciar sesión?',
    );
  });

  it('reconoce solo los problemas que tienen texto', () => {
    expect(isFieldProblem('phone_taken')).toBe(true);
    expect(isFieldProblem('toString')).toBe(false);
    expect(isFieldProblem(undefined)).toBe(false);
  });
});
