import { describe, expect, it } from 'vitest';
import { rememberLoginEmail, takeLoginEmail } from './login-email.ts';

describe('HU-CUE-001 · Correo para iniciar sesión', () => {
  it('HU-CUE-001 · se lee una sola vez', () => {
    rememberLoginEmail('ana@correo.com');
    expect(takeLoginEmail()).toBe('ana@correo.com');
    expect(takeLoginEmail()).toBeUndefined();
  });

  it('HU-CUE-001 · un correo vacío no se guarda', () => {
    rememberLoginEmail('   ');
    expect(takeLoginEmail()).toBeUndefined();
  });
});
