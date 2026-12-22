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
  paternalLastName: 'Pérez',
  maternalLastName: '',
  phone: '+59171234567',
  email: ' Ana.Perez@Gmail.com ',
  password: 'luna verde de enero',
  ageDeclaration: 'adult',
  acceptLegal: true,
  consents: { photos: false, promotions: true, health: false },
  keepSession: false,
  locale: 'es',
  turnstileToken: 'token',
};

const invalid = (...fields: string[]) => ({ ok: false, code: 'validation_failed', fields });

describe('HU-CUE-001 · contrato del registro', () => {
  it('HU-CUE-001 · normaliza los nombres y el correo', () => {
    expect(parseRegistration(form)).toEqual({
      ok: true,
      data: { ...form, firstNames: 'Ana María', email: 'ana.perez@gmail.com' },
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

  it('HU-CUE-001 · un apellido que no llega cuenta como vacío', () => {
    const partial = { ...form, maternalLastName: undefined };
    expect(parseRegistration(partial)).toMatchObject({ ok: true, data: { maternalLastName: '' } });
  });

  it.each([
    ['nombres con números', { firstNames: 'Ana2' }, 'firstNames'],
    ['nombres vacíos', { firstNames: ' ' }, 'firstNames'],
    ['apellido con números', { maternalLastName: 'R0jas' }, 'maternalLastName'],
    ['sin ningún apellido', { paternalLastName: ' ' }, 'lastName'],
    ['celular sin prefijo', { phone: '71234567' }, 'phone'],
    ['correo sin dominio', { email: 'ana@' }, 'email'],
    ['correo muy largo', { email: `${'a'.repeat(250)}@correo.com` }, 'email'],
    ['contraseña corta', { password: 'Ab1!' }, 'password'],
    ['contraseña larga', { password: 'a'.repeat(65) }, 'password'],
    ['contraseña con el nombre', { password: 'soy ana y ya' }, 'password'],
    ['contraseña que no es texto', { password: 12345678 }, 'password'],
    ['sin edad', { ageDeclaration: undefined }, 'ageDeclaration'],
    ['sin aceptar los documentos', { acceptLegal: false }, 'acceptLegal'],
    ['consentimiento desconocido', { consents: { ...form.consents, sms: true } }, 'consents'],
    ['idioma desconocido', { locale: 'fr' }, 'locale'],
    ['un campo de más', { role: 'admin' }, 'role'],
  ])('HU-CUE-001 · rechaza %s y nombra el campo', (_case, change, field) => {
    expect(parseRegistration({ ...form, ...change })).toEqual(invalid(field));
  });

  it('HU-CUE-001 · informa todos los campos juntos, sin la ficha', () => {
    const wrong = {
      ...form,
      phone: undefined,
      firstNames: 'Ana2',
      paternalLastName: '',
      password: 'corta',
    };
    const result = parseRegistration({ ...wrong, turnstileToken: '', role: 'admin' });
    expect(result).toMatchObject({ ok: false, code: 'validation_failed' });
    const { fields } = result as { fields: string[] };
    expect(fields.toSorted()).toEqual(['firstNames', 'lastName', 'password', 'phone', 'role']);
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

  it('HU-CUE-001 · cada error trae su motivo para la app', () => {
    const wrong = { ...form, firstNames: 'Ana2', password: 'katinails' };
    const { error } = registrationSchema.safeParse(wrong);
    expect(error?.issues.map(({ path, message }) => [path[0], message])).toEqual([
      ['firstNames', 'name_letters'],
      ['password', 'password_personal'],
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
