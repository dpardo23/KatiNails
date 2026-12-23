// cspell:ignore Ssssss perez
import { describe, expect, it } from 'vitest';
import { emptyForm, type RegisterFormValues, toRegistration } from './form-values.ts';
import { createResolver, findIssues, issuesIn, type KnownAnswers } from './resolver.ts';

const valid: RegisterFormValues = {
  ...emptyForm(false),
  firstNames: 'Ana María',
  lastNames: 'Pérez Rojas',
  email: 'Ana.Perez@Gmail.com',
  password: 'luna verde de enero',
  ageDeclaration: 'adult',
  acceptLegal: true,
};
const nothingKnown: KnownAnswers = { isBreached: () => false };
const issues = (changes: Partial<RegisterFormValues>, known = nothingKnown) =>
  findIssues({ ...valid, ...changes }, known);
const plain = (problem: string) => ({ problem, details: [] });

describe('HU-CUE-001 · Validación del formulario', () => {
  it('un formulario completo no tiene problemas', () => {
    expect(issues({})).toEqual({});
  });

  it('un formulario vacío pide cada dato obligatorio', () => {
    expect(findIssues(emptyForm(false), nothingKnown)).toEqual({
      firstNames: plain('name_required'),
      lastNames: plain('name_required'),
      email: plain('email_required'),
      password: {
        problem: 'password_incomplete',
        details: ['length', 'lowercase', 'uppercase', 'digit', 'symbol'],
      },
      ageDeclaration: plain('age_required'),
      acceptLegal: plain('legal_required'),
    });
  });

  it.each([
    [{ firstNames: 'Ana2 3' }, 'firstNames', 'name_digits', ['2', '3']],
    [{ lastNames: 'Pérez_' }, 'lastNames', 'name_symbols', ['_']],
    [{ lastNames: 'a!"#$%&' }, 'lastNames', 'name_symbols', ['!', '"', '#', '$', '%']],
    [{ firstNames: '-Ana' }, 'firstNames', 'name_separators', []],
    [{ firstNames: 'a'.repeat(51) }, 'firstNames', 'name_too_long', []],
    [{ email: 'ana.correo.com' }, 'email', 'email_missing_at', []],
    [{ email: 'ana@correo' }, 'email', 'email_missing_domain', []],
    [{ email: 'a na@correo.com' }, 'email', 'email_format', []],
    [{ ageDeclaration: null }, 'ageDeclaration', 'age_required', []],
    [{ password: 'Luna202' }, 'password', 'password_incomplete', ['length', 'symbol']],
    [{ password: 'Ssssss1!' }, 'password', 'password_repeated', []],
    [{ password: 'Luna1234!' }, 'password', 'password_sequence', []],
    [{ password: 'mi katinails favorito' }, 'password', 'password_personal', []],
    [{ password: 'perez y la luna verde' }, 'password', 'password_personal', []],
    [{ password: 'luna verde '.repeat(7).slice(0, 70) }, 'password', 'password_too_long', ['6']],
    [{ password: 'ñandú único '.repeat(5) + 'ñ' }, 'password', 'password_too_heavy', ['4']],
  ] as const)('con %j, el problema de %s es %s %j', (changes, field, problem, details) => {
    expect(issues(changes)).toEqual({ [field]: { problem, details } });
  });

  it('marca el correo repetido hasta que cambia', () => {
    const known = { ...nothingKnown, takenEmail: 'ana.perez@gmail.com' };
    expect(issues({}, known)).toEqual({ email: plain('email_taken') });
    expect(issues({ email: 'otra@gmail.com' }, known)).toEqual({});
  });

  it('marca cada dato que rechazó la API hasta que cambia', () => {
    const { lastNames, email } = valid;
    const known = { ...nothingKnown, rejected: { lastNames, email } };
    const rejected = plain('field_rejected');
    expect(issues({}, known)).toEqual({ lastNames: rejected, email: rejected });
    expect(issues({ lastNames: 'Rojas' }, known)).toEqual({ email: rejected });
  });

  it('marca la contraseña filtrada', () => {
    const known = { isBreached: (password: string) => password === valid.password };
    expect(issues({}, known)).toEqual({ password: plain('password_breached') });
  });

  it('entrega los valores solo si no hay errores, y los problemas se recuperan enteros', async () => {
    const resolver = createResolver(nothingKnown);
    const options = { fields: {}, shouldUseNativeValidation: false };
    expect(resolver(valid, undefined, options)).toEqual({ values: valid, errors: {} });
    const wrong = { ...valid, firstNames: 'Ana23', lastNames: '' };
    const { values, errors } = await resolver(wrong, undefined, options);
    expect(values).toEqual({});
    expect(issuesIn(errors)).toEqual({
      firstNames: { problem: 'name_digits', details: ['2', '3'] },
      lastNames: plain('name_required'),
    });
  });

  it('el cuerpo lleva solo los campos del comando', () => {
    const body = toRegistration(valid, { locale: 'es', turnstileToken: 't' });
    expect(body).toEqual({ ...valid, locale: 'es', turnstileToken: 't' });
  });
});
