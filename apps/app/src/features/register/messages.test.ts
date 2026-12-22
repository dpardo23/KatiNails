// Palabras en portugués: valen solo en este archivo.
// cspell:words conta quer
import { describe, expect, it } from 'vitest';
import { en } from '../../i18n/en.ts';
import { es } from '../../i18n/es.ts';
import { pt } from '../../i18n/pt.ts';
import { isFieldProblem, plainText } from './messages.ts';

describe('HU-CUE-001 · Textos de los errores', () => {
  it('dentro de un enlace quita las marcas del enlace', () => {
    expect(plainText(es.errors.emailTaken)).toBe(
      'Este correo ya tiene una cuenta. ¿Quieres iniciar sesión?',
    );
    expect(plainText(en.errors.phoneTaken)).toBe(
      'This mobile number already has an account. Do you want to sign in?',
    );
    expect(plainText(pt.errors.emailTaken)).toBe('Este e-mail já tem uma conta. Quer entrar?');
  });

  it('quita todas las marcas conocidas, también las que quedan al quitar otra', () => {
    expect(plainText(es.register.acceptLegal)).toBe(
      'Acepto los Términos y condiciones y la Política de privacidad',
    );
    expect(plainText('a <lo<login>gin>b</login> c')).toBe('a b c');
    expect(plainText('a <b>c</b>')).toBe('a <b>c</b>');
  });

  it('reconoce solo los problemas que tienen texto', () => {
    expect(isFieldProblem('phone_taken')).toBe(true);
    expect(isFieldProblem('toString')).toBe(false);
    expect(isFieldProblem(undefined)).toBe(false);
  });
});
