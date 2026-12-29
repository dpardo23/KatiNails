import { expect, test } from 'vitest';
import { passwordResetRequested } from './password-reset.ts';

test('HU-CUE-006 · un código para recuperar la contraseña pide su envío', () => {
  const payload = {
    accountId: 'a1',
    email: 'ana@correo.com',
    locale: 'pt',
    codeId: 'c1',
    sealedCode: 'cifrado',
    expiresAt: '2026-12-28T14:10:00.000Z',
  } as const;
  expect(passwordResetRequested(payload)).toEqual({
    event: 'password_reset_requested',
    payload,
  });
});
