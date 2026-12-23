// Palabras en portugués: valen solo en este archivo.
// cspell:words conta quer
import i18next from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import { en } from '../../i18n/en.ts';
import { es } from '../../i18n/es.ts';
import { pt } from '../../i18n/pt.ts';
import type { FieldName } from './form-values.ts';
import { type FieldProblem, isFieldProblem, issueText, plainText } from './messages.ts';

describe('HU-CUE-001 · Textos de los errores', () => {
  it('dentro de un enlace quita las marcas del enlace', () => {
    expect(plainText(es.errors.emailTaken)).toBe(
      'Este correo ya tiene una cuenta. ¿Quieres iniciar sesión?',
    );
    expect(plainText(en.errors.emailTaken)).toBe(
      'This email already has an account. Do you want to sign in?',
    );
    expect(plainText(pt.errors.emailTaken)).toBe('Este email já tem uma conta. Quer entrar?');
  });

  it('quita todas las marcas conocidas, también las que quedan al quitar otra', () => {
    expect(plainText(es.register.acceptLegal)).toBe(
      'Acepto los Términos y condiciones y la Política de privacidad',
    );
    expect(plainText('a <lo<login>gin>b</login> c')).toBe('a b c');
    expect(plainText('a <b>c</b>')).toBe('a <b>c</b>');
  });

  it('reconoce solo los problemas que tienen texto', () => {
    expect(isFieldProblem('email_taken')).toBe(true);
    expect(isFieldProblem('toString')).toBe(false);
    expect(isFieldProblem(undefined)).toBe(false);
  });
});

describe('HU-CUE-001 · El error dice qué está mal', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'es',
      resources: { es: { translation: es }, en: { translation: en }, pt: { translation: pt } },
      interpolation: { prefix: '{', suffix: '}', escapeValue: false },
    });
  });
  const text = (field: FieldName, problem: FieldProblem, details: string[] = [], language = 'es') =>
    issueText({ problem, details }, field, i18next.getFixedT(language), language);

  it.each([
    ['firstNames', 'name_digits', ['2'], 'El nombre no puede llevar números. Quita el 2'],
    ['firstNames', 'name_digits', ['2', '3'], 'El nombre no puede llevar números. Quita el 2 y 3'],
    ['firstNames', 'name_symbols', ['@'], 'El nombre no puede llevar símbolos. Quita @'],
    ['lastNames', 'name_symbols', ['_'], 'El apellido no puede llevar símbolos. Quita _'],
    ['lastNames', 'name_required', [], 'Escribe tus apellidos'],
    ['firstNames', 'name_too_long', [], 'Llegaste al máximo de 50 letras'],
    ['lastNames', 'name_too_long', [], 'Llegaste al máximo de 80 letras'],
    [
      'password',
      'password_incomplete',
      ['length', 'uppercase', 'digit', 'symbol'],
      'Falta: 8 caracteres, una mayúscula, un número y un símbolo',
    ],
    ['password', 'password_too_long', ['6'], 'Usa 64 caracteres o menos. Te sobran 6'],
  ] as const)('%s · %s %j', (field, problem, details, expected) => {
    expect(text(field, problem, [...details])).toBe(expected);
  });

  it('arma las listas en el idioma visible', () => {
    const rules = ['length', 'digit'];
    expect(text('password', 'password_incomplete', rules, 'en')).toBe(
      'Missing: 8 characters and a number',
    );
    expect(text('password', 'password_incomplete', rules, 'pt')).toBe(
      'Falta: 8 caracteres e um número',
    );
  });
});
