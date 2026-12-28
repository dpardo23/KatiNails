import { describe, expect, it } from 'vitest';
import { parseSignIn, signInResponseSchema } from './index.ts';

const form = {
  email: ' Ana.Perez@Gmail.com ',
  password: 'luna verde de enero',
  keepSession: false,
  turnstileToken: 'token',
};
const invalid = (...fields: string[]) => ({ ok: false, code: 'validation_failed', fields });
const captchaFailed = { ok: false, code: 'captcha_failed' };

describe('HU-CUE-003 · contrato del inicio de sesión', () => {
  it('HU-CUE-003 · normaliza el correo y deja la contraseña tal cual', () => {
    const password = ' Ab1 ';
    expect(parseSignIn({ ...form, password })).toEqual({
      ok: true,
      data: { ...form, password, email: 'ana.perez@gmail.com' },
    });
  });

  it('HU-CUE-003 · la contraseña no pasa las reglas del registro, solo un largo', () => {
    const parse = (length: number) => parseSignIn({ ...form, password: 'a'.repeat(length) });
    expect(parse(1)).toMatchObject({ ok: true });
    expect(parse(256)).toMatchObject({ ok: true });
    expect(parse(0)).toEqual(invalid('password'));
    expect(parse(257)).toEqual(invalid('password'));
  });

  it.each([
    ['correo sin arroba', { email: 'ana' }, 'email'],
    ['sin contraseña', { password: undefined }, 'password'],
    ['sin la casilla', { keepSession: undefined }, 'keepSession'],
    ['campo de más', { role: 'admin' }, 'role'],
  ])('HU-CUE-003 · rechaza: %s', (_case, changes, field) => {
    expect(parseSignIn({ ...form, ...changes })).toEqual(invalid(field));
    expect(parseSignIn({ ...form, ...changes, turnstileToken: '' })).toEqual(invalid(field));
  });

  it.each([undefined, '', 'X'.repeat(2049)])(
    'HU-CUE-003 · una ficha de Turnstile con mala forma es un captcha fallido',
    (turnstileToken) => {
      expect(parseSignIn({ ...form, turnstileToken })).toEqual(captchaFailed);
    },
  );

  it.each([true, false])('HU-CUE-003 · la respuesta admite emailVerified: %s', (emailVerified) => {
    const session = {
      access_token: 'a',
      refresh_token: 'r',
      expires_in: 3600,
      expires_at: 1,
      token_type: 'bearer',
    };
    const accountId = '3f0c8a52-6d0f-4a53-9a55-0d5b1c1f7a10';
    const response = { session, accountId, email: 'ana@correo.com', emailVerified };
    expect(signInResponseSchema.parse(response)).toStrictEqual(response);
  });
});
