import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { DomainError } from './domain-error.ts';
import {
  assertEmailVerified,
  checkCodeAttempt,
  emailVerificationRequested,
  messageLocale,
  resendWaitSeconds,
} from './email-verification.ts';

const sentAt = new Date('2026-12-24T14:00:00Z');
const after = (seconds: number) => new Date(sentAt.getTime() + seconds * 1000);
const expiresAt = after(10 * 60);

describe('HU-CUE-002 · intento con un código', () => {
  test.each([0, 4])('HU-CUE-002 · Código correcto con %i incorrectos antes', (attempts) => {
    expect(checkCodeAttempt({ attempts, expiresAt }, true, after(120))).toEqual({
      result: 'verified',
    });
  });

  test.each([
    [9 * 60, 'verified'],
    [10 * 60 - 0.001, 'verified'],
    [10 * 60, 'code_expired'],
    [11 * 60, 'code_expired'],
  ])('HU-CUE-002 · Vencimiento a los 10 min: a los %d s, %s', (seconds, result) => {
    expect(checkCodeAttempt({ attempts: 0, expiresAt }, true, after(seconds))).toEqual({ result });
  });

  test('HU-CUE-002 · Un código incorrecto y vencido no suma un intento', () => {
    expect(checkCodeAttempt({ attempts: 4, expiresAt }, false, expiresAt)).toEqual({
      result: 'code_expired',
    });
  });

  test.each([
    [0, 4],
    [1, 3],
    [2, 2],
    [3, 1],
  ])('HU-CUE-002 · Código incorrecto con %i antes: quedan %i', (attempts, attemptsLeft) => {
    expect(checkCodeAttempt({ attempts, expiresAt }, false, after(120))).toEqual({
      result: 'code_invalid',
      attempts: attempts + 1,
      attemptsLeft,
    });
  });

  test('HU-CUE-002 · Quinto código incorrecto', () => {
    expect(checkCodeAttempt({ attempts: 4, expiresAt }, false, after(120))).toEqual({
      result: 'code_attempts_exceeded',
      attempts: 5,
    });
  });

  test.each([
    ['correcto', true, after(120)],
    ['incorrecto', false, after(120)],
    ['correcto y vencido', true, expiresAt],
  ])('HU-CUE-002 · Código %s después de 5 incorrectos', (_case, matches, now) => {
    expect(checkCodeAttempt({ attempts: 5, expiresAt }, matches, now)).toEqual({
      result: 'code_attempts_exceeded',
      attempts: 5,
    });
  });
});

describe('HU-CUE-002 · espera entre códigos', () => {
  test.each([
    [0, 60],
    [30, 30],
    [59, 1],
    [59.001, 1],
    [60, 0],
    [61, 0],
    [-5, 60],
  ])('HU-CUE-002 · Espera de 60 s entre códigos: a los %d s faltan %i', (seconds, wait) => {
    expect(resendWaitSeconds(sentAt, after(seconds))).toBe(wait);
  });

  test('HU-CUE-002 · La espera es siempre un entero de 0 a 60', () => {
    fc.assert(
      fc.property(fc.integer({ min: -120_000, max: 120_000 }), (milliseconds) => {
        const wait = resendWaitSeconds(sentAt, after(milliseconds / 1000));
        return Number.isInteger(wait) && wait >= 0 && wait <= 60;
      }),
    );
  });
});

describe('HU-CUE-002 · cuenta', () => {
  test('HU-CUE-002 · un código nuevo pide su envío', () => {
    const payload = {
      accountId: 'a1',
      email: 'ana.perez@gmail.com',
      locale: 'pt',
      codeId: 'c1',
      sealedCode: 'cifrado',
      expiresAt: expiresAt.toISOString(),
    } as const;
    expect(emailVerificationRequested(payload)).toEqual({
      event: 'email_verification_requested',
      payload,
    });
  });

  test('HU-CUE-002 · Regla para reservar o comprar: verificado', () => {
    expect(() => {
      assertEmailVerified({ emailVerifiedAt: sentAt });
    }).not.toThrow();
  });

  test('HU-CUE-002 · Regla para reservar o comprar: sin verificar', () => {
    const check = () => {
      assertEmailVerified({ emailVerifiedAt: null });
    };
    expect(check).toThrow(DomainError);
    expect(check).toThrow(
      expect.objectContaining({
        name: 'DomainError',
        code: 'email_not_verified',
        message: 'email_not_verified',
      }),
    );
  });

  test.each([
    ['pt', 'pt'],
    ['en', 'en'],
    [null, 'es'],
  ] as const)('HU-CUE-002 · Idioma del correo con la cuenta en %s: %s', (locale, expected) => {
    expect(messageLocale(locale)).toBe(expected);
  });
});
