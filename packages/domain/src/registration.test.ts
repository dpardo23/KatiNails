import { describe, expect, test } from 'vitest';
import { AGE_DECLARATIONS, LOCALES, registrationEvents } from './registration.ts';

describe('HU-CUE-001 · registro', () => {
  test('HU-CUE-001 · valores permitidos de edad e idioma', () => {
    expect(AGE_DECLARATIONS).toEqual(['adult', 'minor_14_18']);
    expect(LOCALES).toEqual(['es', 'en', 'pt']);
  });

  test('HU-CUE-001 · un registro pide el envío del código de verificación', () => {
    const account = { accountId: 'a1', email: 'ana.perez@gmail.com', locale: 'pt' } as const;
    expect(registrationEvents(account)).toEqual([
      { event: 'email_verification_requested', payload: account },
    ]);
  });
});
