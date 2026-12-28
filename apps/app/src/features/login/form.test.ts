import { describe, expect, it } from 'vitest';
import { findProblems, resolver, toSignIn } from './form.ts';

const values = { email: 'ana@correo.com', password: 'luna verde de enero', keepSession: false };

describe('HU-CUE-003 · Revisión del formulario', () => {
  it.each([
    ['', { email: 'errors.emailRequired' }],
    ['   ', { email: 'errors.emailRequired' }],
    ['ana.correo.com', { email: 'errors.emailMissingAt' }],
    ['ana@correo', { email: 'errors.emailMissingDomain' }],
    ['ana perez@correo.com', { email: 'errors.emailFormat' }],
    [' Ana@Correo.com ', {}],
  ])('HU-CUE-003 · correo %j', (email, problems) => {
    expect(findProblems({ ...values, email })).toEqual(problems);
  });

  it.each([
    ['', { password: 'errors.passwordRequired' }],
    // Una cuenta vieja puede no cumplir las reglas de hoy.
    ['a', {}],
    ['x'.repeat(257), { password: 'errors.fieldRejected' }],
  ])('HU-CUE-003 · contraseña %j', (password, problems) => {
    expect(findProblems({ ...values, password })).toEqual(problems);
  });

  it('HU-CUE-003 · el formulario recibe los datos o los problemas', () => {
    const options = { fields: {}, shouldUseNativeValidation: false };
    expect(resolver(values, undefined, options)).toEqual({ values, errors: {} });
    expect(resolver({ ...values, password: '' }, undefined, options)).toEqual({
      values: {},
      errors: { password: { type: 'errors.passwordRequired' } },
    });
  });

  it('HU-CUE-003 · el cuerpo lleva solo lo que pide la API', () => {
    expect(JSON.stringify(toSignIn(values, 'ficha'))).toBe(
      '{"email":"ana@correo.com","password":"luna verde de enero","keepSession":false,"turnstileToken":"ficha"}',
    );
  });
});
