import { describe, expect, it } from 'vitest';
import { emptyForm, type RegisterFormValues, toRegistration } from './form-values.ts';
import { createResolver, findProblems, type KnownAnswers } from './resolver.ts';

const valid: RegisterFormValues = {
  ...emptyForm(false),
  firstNames: 'Ana María',
  paternalLastName: 'Pérez',
  phoneNumber: '712 34567',
  email: 'Ana.Perez@Gmail.com',
  password: 'luna verde de enero',
  passwordConfirm: 'luna verde de enero',
  ageDeclaration: 'adult',
  acceptLegal: true,
};
const nothingKnown: KnownAnswers = { isBreached: () => false };
const problems = (changes: Partial<RegisterFormValues>, known = nothingKnown) =>
  findProblems({ ...valid, ...changes }, known);

describe('HU-CUE-001 · Validación del formulario', () => {
  it('un formulario completo no tiene problemas', () => {
    expect(problems({})).toEqual({});
  });

  it('un formulario vacío pide cada dato obligatorio', () => {
    expect(findProblems(emptyForm(false), nothingKnown)).toEqual({
      firstNames: 'first_names_required',
      maternalLastName: 'last_name_required',
      phoneNumber: 'phone_required',
      email: 'email_required',
      password: 'password_too_short',
      ageDeclaration: 'age_required',
      acceptLegal: 'legal_required',
    });
  });

  it.each([
    [{ firstNames: 'Ana2' }, { firstNames: 'name_letters' }],
    [{ maternalLastName: 'R0jas' }, { maternalLastName: 'name_letters' }],
    [{ phoneNumber: '7123' }, { phoneNumber: 'phone_format' }],
    [{ phoneCountry: 'AR' as const }, { phoneNumber: 'phone_format' }],
    [{ email: 'ana@' }, { email: 'email_format' }],
    [{ passwordConfirm: 'otra' }, { passwordConfirm: 'password_mismatch' }],
    [{ ageDeclaration: null }, { ageDeclaration: 'age_required' }],
  ])('con %j el problema es %j', (changes, expected) => {
    expect(problems(changes)).toEqual(expected);
  });

  it('aplica a la contraseña las reglas compartidas, con los demás datos', () => {
    const withPassword = (password: string) => problems({ password, passwordConfirm: password });
    expect(withPassword('mi katinails favorito')).toEqual({ password: 'password_personal' });
    expect(withPassword('perez y la luna')).toEqual({ password: 'password_personal' });
    expect(withPassword('a'.repeat(65))).toEqual({ password: 'password_too_long' });
  });

  it('marca el correo y el celular repetidos hasta que cambian', () => {
    const known = {
      ...nothingKnown,
      takenEmail: 'ana.perez@gmail.com',
      takenPhone: '+59171234567',
    };
    expect(problems({}, known)).toEqual({ email: 'email_taken', phoneNumber: 'phone_taken' });
    expect(problems({ email: 'otra@gmail.com', phoneNumber: '76543210' }, known)).toEqual({});
  });

  it('marca la contraseña filtrada', () => {
    const known = { isBreached: (password: string) => password === valid.password };
    expect(problems({}, known)).toEqual({ password: 'password_breached' });
  });

  it('entrega los valores solo si no hay errores', () => {
    const resolver = createResolver(nothingKnown);
    const options = { fields: {}, shouldUseNativeValidation: false };
    expect(resolver(valid, undefined, options)).toEqual({ values: valid, errors: {} });
    expect(resolver({ ...valid, firstNames: 'Ana2' }, undefined, options)).toEqual({
      values: {},
      errors: { firstNames: { type: 'validate', message: 'name_letters' } },
    });
  });

  it('el cuerpo lleva el celular en E.164 y nunca la confirmación', () => {
    const body = toRegistration(valid, { locale: 'es', turnstileToken: 't' });
    expect(body).toMatchObject({ phone: '+59171234567', locale: 'es', turnstileToken: 't' });
    expect(body).not.toHaveProperty('passwordConfirm');
  });
});
