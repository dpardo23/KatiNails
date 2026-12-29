import { describe, expect, it } from 'vitest';
import {
  parsePasswordReset,
  parsePasswordResetRequest,
  passwordResetResponseSchema,
} from './index.ts';

const request = { email: ' Ana.Perez@Gmail.com ', turnstileToken: 'token' };
const reset = { ...request, code: '048291', password: 'sol de mayo en la plaza' };
const invalid = (...fields: string[]) => ({ ok: false, code: 'validation_failed', fields });
const captchaFailed = { ok: false, code: 'captcha_failed' };

describe('HU-CUE-006 · contrato para recuperar la contraseña', () => {
  it('HU-CUE-006 · normaliza el correo y deja la contraseña tal cual', () => {
    const email = 'ana.perez@gmail.com';
    expect(parsePasswordResetRequest(request)).toEqual({ ok: true, data: { ...request, email } });
    const password = ' Sol de mayo en la plaza ';
    expect(parsePasswordReset({ ...reset, password })).toEqual({
      ok: true,
      data: { ...reset, email, password },
    });
  });

  it.each([
    ['correo sin arroba', { email: 'ana' }, 'email'],
    ['campo de más', { role: 'admin' }, 'role'],
  ])('HU-CUE-006 · los dos comandos rechazan: %s', (_case, changes, field) => {
    expect(parsePasswordResetRequest({ ...request, ...changes })).toEqual(invalid(field));
    expect(parsePasswordReset({ ...reset, ...changes })).toEqual(invalid(field));
  });

  it.each([
    ['sin código', { code: undefined }, 'code'],
    ['código de 5 dígitos', { code: '12345' }, 'code'],
    ['código con letras', { code: '12345a' }, 'code'],
    ['sin contraseña', { password: undefined }, 'password'],
    ['contraseña incompleta', { password: 'Ab1!' }, 'password'],
    ['contraseña de 65 letras', { password: 'a'.repeat(65) }, 'password'],
    ['contraseña con una secuencia', { password: 'lluvia 1234 en la plaza' }, 'password'],
    ['contraseña con su correo', { password: 'la casa de ana.perez' }, 'password'],
  ])('HU-CUE-006 · la confirmación rechaza: %s', (_case, changes, field) => {
    expect(parsePasswordReset({ ...reset, ...changes })).toEqual(invalid(field));
  });

  it('HU-CUE-006 · informa juntos el código y la contraseña', () => {
    expect(parsePasswordReset({ ...reset, code: '', password: 'corta' })).toEqual(
      invalid('code', 'password'),
    );
  });

  it.each([undefined, '', 'X'.repeat(2049)])(
    'HU-CUE-006 · una ficha de Turnstile con mala forma es un captcha fallido',
    (turnstileToken) => {
      expect(parsePasswordResetRequest({ ...request, turnstileToken })).toEqual(captchaFailed);
      expect(parsePasswordReset({ ...reset, turnstileToken })).toEqual(captchaFailed);
    },
  );

  it('HU-CUE-006 · la respuesta solo dice que la contraseña cambió', () => {
    const response = { passwordChanged: true };
    expect(passwordResetResponseSchema.parse(response)).toStrictEqual(response);
  });
});
