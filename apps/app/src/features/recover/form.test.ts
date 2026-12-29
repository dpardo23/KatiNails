import { describe, expect, it } from 'vitest';
import { EMPTY_FORM, findIssues, type RecoverValues } from './form.ts';

const PASSWORD = 'sol de mayo en la plaza';
const valid: RecoverValues = {
  email: 'ana@correo.com',
  code: '482913',
  password: PASSWORD,
  confirmPassword: PASSWORD,
};
/** Escribe la misma contraseña en los dos campos. */
const withPassword = (password: string) => ({ ...valid, password, confirmPassword: password });

describe('HU-CUE-006 · Validación del formulario', () => {
  it('HU-CUE-006 · completo no tiene problemas', () => {
    expect(findIssues(valid)).toEqual({});
  });

  it('HU-CUE-006 · vacío pide cada dato', () => {
    expect(findIssues(EMPTY_FORM)).toMatchObject({
      email: 'errors.emailRequired',
      code: 'errors.codeIncomplete',
      password: { problem: 'password_incomplete' },
      confirmPassword: 'recover.confirmPassword',
    });
  });

  it.each([
    ['ana', 'errors.emailMissingAt'],
    ['ana@correo', 'errors.emailMissingDomain'],
    ['ana maria@correo.com', 'errors.emailFormat'],
  ])('HU-CUE-006 · el correo "%s" da %s', (email, message) => {
    expect(findIssues({ ...valid, email }).email).toBe(message);
  });

  it.each([
    ['Ab1!', { problem: 'password_incomplete', details: ['length'] }],
    ['luna ana@correo.com', { problem: 'password_personal', details: [] }],
    ['luna verde '.repeat(6), { problem: 'password_too_long', details: ['2'] }],
  ])('HU-CUE-006 · la contraseña "%s" da %j', (password, issue) => {
    expect(findIssues(withPassword(password)).password).toEqual(issue);
  });

  it('HU-CUE-006 · la contraseña filtrada y la que rechazó la API siguen marcadas', () => {
    expect(findIssues(valid, { breached: PASSWORD }).password?.problem).toBe('password_breached');
    expect(findIssues(valid, { rejected: PASSWORD }).password?.problem).toBe('password_personal');
    const other = withPassword('luna verde de enero');
    expect(findIssues(other, { breached: PASSWORD, rejected: PASSWORD })).toEqual({});
  });

  it('HU-CUE-006 · la confirmación tiene que ser igual', () => {
    expect(findIssues({ ...valid, confirmPassword: '' }).confirmPassword).toBe(
      'recover.confirmPassword',
    );
    expect(findIssues({ ...valid, confirmPassword: 'otra' }).confirmPassword).toBe(
      'errors.passwordsDiffer',
    );
  });
});
