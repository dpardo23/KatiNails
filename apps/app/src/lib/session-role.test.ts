import { describe, expect, it } from 'vitest';
import { roleOf } from './session-role.ts';

/** Como lo arma Auth: el JSON en UTF-8 y en base64url, sin relleno. */
function tokenWith(claims: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(claims));
  const base64 = btoa(String.fromCharCode(...bytes));
  return `cabecera.${base64.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}.firma`;
}

describe('HU-GEN-001 · La app lee el rol de la sesión', () => {
  it.each([
    ['client', 'client'],
    ['employee', 'employee'],
    ['admin', 'admin'],
    ['backup', undefined],
    ['', undefined],
    [undefined, undefined],
  ])('HU-GEN-001 · el claim %j da el rol %j', (claim, role) => {
    expect(roleOf(tokenWith({ sub: 'u1', user_role: claim }))).toBe(role);
  });

  it('HU-GEN-001 · lee un token con tildes y con los signos propios de base64url', () => {
    const token = tokenWith({ name: 'Ñandú ¿¿¿>>>~~~ÿÿÿ', user_role: 'client' });
    expect(token).toMatch(/[-_]/);
    expect(roleOf(token)).toBe('client');
  });

  it.each(['', 'sin puntos', 'a.%%%.c', tokenWith(null)])(
    'HU-GEN-001 · un token ilegible no tiene rol (caso %#)',
    (token) => {
      expect(roleOf(token)).toBeUndefined();
    },
  );
});
