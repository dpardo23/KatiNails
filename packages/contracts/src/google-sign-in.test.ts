import { describe, expect, it } from 'vitest';
import { googleSignInResponseSchema, parseGoogleSignIn } from './index.ts';

const body = { idToken: 'a.b.c', nonce: 'valor-en-claro', keepSession: false };
const invalid = (...fields: string[]) => ({ ok: false, code: 'validation_failed', fields });

describe('HU-CUE-005 · contrato de continuar con Google', () => {
  it('HU-CUE-005 · acepta el cuerpo tal cual', () => {
    expect(parseGoogleSignIn(body)).toEqual({ ok: true, data: body });
  });

  it.each([
    ['sin token', { idToken: undefined }, 'idToken'],
    ['token vacío', { idToken: '' }, 'idToken'],
    ['token muy largo', { idToken: 'a'.repeat(8193) }, 'idToken'],
    ['sin nonce', { nonce: undefined }, 'nonce'],
    ['nonce vacío', { nonce: '' }, 'nonce'],
    ['nonce muy largo', { nonce: 'a'.repeat(257) }, 'nonce'],
    ['sin la casilla', { keepSession: undefined }, 'keepSession'],
    ['campo de más', { email: 'ana@correo.com' }, 'email'],
    ['ficha de Turnstile', { turnstileToken: 'ficha' }, 'turnstileToken'],
  ])('HU-CUE-005 · rechaza: %s', (_case, changes, field) => {
    expect(parseGoogleSignIn({ ...body, ...changes })).toEqual(invalid(field));
  });

  it('HU-CUE-005 · la respuesta siempre lleva el correo verificado', () => {
    const response = {
      session: {
        access_token: 'a',
        refresh_token: 'r',
        expires_in: 3600,
        expires_at: 1,
        token_type: 'bearer',
      },
      accountId: '3f0c8a52-6d0f-4a53-9a55-0d5b1c1f7a10',
      email: 'ana@correo.com',
      emailVerified: true,
      needsOnboarding: false,
      accountClaimed: true,
    };
    expect(googleSignInResponseSchema.parse(response)).toStrictEqual(response);
    const unverified = { ...response, emailVerified: false };
    expect(googleSignInResponseSchema.safeParse(unverified).success).toBe(false);
  });
});
