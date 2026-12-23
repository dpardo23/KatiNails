// cspell:ignore perez
import { describe, expect, it, test } from 'vitest';
import {
  apiErrorSchema,
  idempotencyKeySchema,
  parseRegistration,
  registrationSchema,
  sessionSchema,
} from './index.ts';

const form = {
  firstNames: '  Ana   María ',
  lastNames: ' Pérez  Rojas',
  email: ' Ana.Perez@Gmail.com ',
  password: 'luna verde de enero',
  ageDeclaration: 'adult',
  acceptLegal: true,
  keepSession: false,
  locale: 'es',
  turnstileToken: 'token',
};

const invalid = (...fields: string[]) => ({ ok: false, code: 'validation_failed', fields });

describe('HU-CUE-001 · contrato del registro', () => {
  it('HU-CUE-001 · normaliza los nombres y el correo', () => {
    expect(parseRegistration(form)).toEqual({
      ok: true,
      data: {
        ...form,
        firstNames: 'Ana María',
        lastNames: 'Pérez Rojas',
        email: 'ana.perez@gmail.com',
      },
    });
  });

  it('HU-CUE-001 · el correo admite hasta 254 caracteres', () => {
    const emailOf = (length: number) => {
      const domain = `${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(length - 197)}.com`;
      return `${'a'.repeat(64)}@${domain}`;
    };
    expect(emailOf(254)).toHaveLength(254);
    expect(parseRegistration({ ...form, email: emailOf(254) })).toMatchObject({ ok: true });
    expect(parseRegistration({ ...form, email: emailOf(255) })).toEqual(invalid('email'));
  });

  it('HU-CUE-001 · los nombres admiten 50 caracteres y los apellidos 80', () => {
    const names = (first: number, last: number) =>
      parseRegistration({ ...form, firstNames: 'n'.repeat(first), lastNames: 'p'.repeat(last) });
    expect(names(50, 80)).toMatchObject({ ok: true });
    expect(names(51, 80)).toEqual(invalid('firstNames'));
    expect(names(50, 81)).toEqual(invalid('lastNames'));
  });

  it.each([
    ['nombres con números', { firstNames: 'Ana2' }, 'firstNames'],
    ['nombres vacíos', { firstNames: ' ' }, 'firstNames'],
    ['apellidos con números', { lastNames: 'R0jas' }, 'lastNames'],
    ['apellidos vacíos', { lastNames: ' ' }, 'lastNames'],
    ['sin apellidos', { lastNames: undefined }, 'lastNames'],
    ['correo sin arroba', { email: 'ana' }, 'email'],
    ['correo con un espacio', { email: 'ana maria@correo.com' }, 'email'],
    ['correo sin dominio', { email: 'ana@' }, 'email'],
    ['correo muy largo', { email: `${'a'.repeat(250)}@correo.com` }, 'email'],
    ['contraseña corta', { password: 'Ab1!' }, 'password'],
    ['contraseña larga', { password: 'a'.repeat(65) }, 'password'],
    ['contraseña con el nombre', { password: 'soy ana y ya llegué' }, 'password'],
    ['contraseña que no es texto', { password: 12345678 }, 'password'],
    ['sin edad', { ageDeclaration: undefined }, 'ageDeclaration'],
    ['sin aceptar los documentos', { acceptLegal: false }, 'acceptLegal'],
    ['un campo que ya no se pide', { phone: '+59171234567' }, 'phone'],
    ['idioma desconocido', { locale: 'fr' }, 'locale'],
    ['un campo de más', { role: 'admin' }, 'role'],
  ])('HU-CUE-001 · rechaza %s y nombra el campo', (_case, change, field) => {
    expect(parseRegistration({ ...form, ...change })).toEqual(invalid(field));
  });

  it('HU-CUE-001 · informa todos los campos juntos, sin la ficha', () => {
    const wrong = {
      ...form,
      email: undefined,
      firstNames: 'Ana2',
      lastNames: '',
      password: 'corta',
    };
    const result = parseRegistration({ ...wrong, turnstileToken: '', role: 'admin' });
    expect(result).toMatchObject({ ok: false, code: 'validation_failed' });
    const { fields } = result as { fields: string[] };
    expect(fields.toSorted()).toEqual(['email', 'firstNames', 'lastNames', 'password', 'role']);
  });

  it.each([undefined, '', 'X'.repeat(2049), 7])(
    'HU-CUE-001 · una ficha con mala forma es un captcha fallido (caso %#)',
    (turnstileToken) => {
      expect(parseRegistration({ ...form, turnstileToken })).toEqual({
        ok: false,
        code: 'captcha_failed',
      });
    },
  );

  it.each([null, 'texto', [], 3])('HU-CUE-001 · un cuerpo que no es un objeto (%j)', (body) => {
    expect(parseRegistration(body)).toEqual(invalid());
  });

  it.each([
    [{ firstNames: 'Ana2' }, 'firstNames', 'name_digits'],
    [{ firstNames: undefined }, 'firstNames', 'name_required'],
    [{ lastNames: 'Pérez_' }, 'lastNames', 'name_symbols'],
    [{ lastNames: '-Pérez' }, 'lastNames', 'name_separators'],
    [{ email: 'ana.correo.com' }, 'email', 'email_missing_at'],
    [{ email: 'ana@correo' }, 'email', 'email_missing_domain'],
    [{ email: 'a b@correo.com' }, 'email', 'email_format'],
    [{ password: 'corta' }, 'password', 'password_incomplete'],
    [{ password: 'Ssssss1!' }, 'password', 'password_repeated'],
    [{ password: 'Luna1234!' }, 'password', 'password_sequence'],
    [{ password: 'mi katinails favorito' }, 'password', 'password_personal'],
    [{ password: 'perez y la luna verde' }, 'password', 'password_personal'],
    [{ password: 'luna verde '.repeat(6) }, 'password', 'password_too_long'],
    [{ ageDeclaration: '' }, 'ageDeclaration', 'age_required'],
    [{ acceptLegal: false }, 'acceptLegal', 'legal_required'],
  ])('HU-CUE-001 · %j trae un solo motivo para la app: %s, %s', (change, field, message) => {
    const { error } = registrationSchema.safeParse({ ...form, ...change });
    expect(error?.issues.map((issue) => [issue.path[0], issue.message])).toEqual([
      [field, message],
    ]);
  });
});

test('HU-CUE-001 · la sesión descarta lo que no necesita la app', () => {
  const session = {
    access_token: 'a',
    refresh_token: 'r',
    expires_in: 3600,
    expires_at: 1,
    token_type: 'bearer',
  };
  expect(sessionSchema.parse({ ...session, user: { id: 'x' } })).toEqual(session);
});

test('HU-CUE-001 · la llave de idempotencia es un UUID v4', () => {
  const key = 'A1B2C3D4-0000-4000-8000-000000000000';
  expect(idempotencyKeySchema.parse(key)).toBe(key.toLowerCase());
  expect(idempotencyKeySchema.safeParse('a1b2c3d4-0000-1000-8000-000000000000').success).toBe(
    false,
  );
});

test('HU-CUE-001 · el error solo acepta códigos conocidos', () => {
  const request_id = 'a1b2c3d4-0000-4000-8000-000000000000';
  expect(apiErrorSchema.safeParse({ error: 'email_taken', request_id }).success).toBe(true);
  expect(apiErrorSchema.safeParse({ error: 'otro', request_id }).success).toBe(false);
});
