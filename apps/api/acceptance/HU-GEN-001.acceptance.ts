import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { countCommands } from './support/database.ts';
import { expectError } from './support/registration.ts';
import {
  callCommand,
  newSession,
  newStaffSessions,
  readClaims,
  signWithForeignKey,
  signWithHs256,
  signWithLocalKey,
} from './support/sessions.ts';

// Las sesiones y los tokens se preparan fuera de las pruebas: si algo de esto falla, falla el
// archivo entero, y `test.fails` no lo esconde.
const [lucia, ana, admin, backup, withoutRole] = await Promise.all([
  newSession('client'),
  newStaffSessions('employee'),
  newStaffSessions('admin'),
  newSession('backup'),
  newSession(null),
]);
const [resigned, expired, hs256] = await Promise.all([
  signWithLocalKey(lucia),
  signWithLocalKey(lucia, { exp: Math.floor(Date.now() / 1000) - 3600 }),
  signWithHs256(lucia),
]);
const foreign = signWithForeignKey(lucia);

for (const [person, role, tokens] of [
  ['Lucía', 'client', [lucia]],
  ['Ana', 'employee', [ana.aal1, ana.aal2]],
  ['la admin', 'admin', [admin.aal1, admin.aal2]],
] as const) {
  test.fails(`HU-GEN-001 · El rol viaja en la sesión · ${person}`, () => {
    for (const token of tokens) expect(readClaims(token)['user_role']).toBe(role);
  });
}

test.fails('HU-GEN-001 · Rol técnico de respaldo', async () => {
  expectError(await callCommand(backup), 403, 'forbidden');
});

test.fails('HU-GEN-001 · Cuenta sin rol', async () => {
  expect(readClaims(withoutRole)).not.toHaveProperty('user_role');
  expectError(await callCommand(withoutRole), 403, 'forbidden');
});

test.fails('HU-GEN-001 · El rol solo sale del token verificado', async () => {
  expect(readClaims(lucia)['user_role']).toBe('client');
  // Con el rol del encabezado, a Lucía le faltaría el segundo factor y a Ana no.
  const asAdmin = await callCommand(lucia, { headers: { 'x-user-role': 'admin' } });
  expectError(asAdmin, 404, 'not_found');
  const asClient = await callCommand(ana.aal1, { headers: { 'x-user-role': 'client' } });
  expectError(asClient, 403, 'mfa_required');
});

test.fails('HU-GEN-001 · Personal sin segundo factor', async () => {
  expectError(await callCommand(ana.aal1), 403, 'mfa_required');
  // Con el segundo factor, la misma persona sí pasa.
  expectError(await callCommand(ana.aal2), 404, 'not_found');
});

// Calidad y seguridad
test.fails('HU-GEN-001 · Token falso (ADR-0039, punto 1)', async () => {
  // El mismo token, vigente y vuelto a firmar con la llave verdadera, sí pasa.
  expectError(await callCommand(resigned), 404, 'not_found');
  const keys: string[] = [];
  for (const token of [foreign, hs256, expired]) {
    const key = randomUUID();
    keys.push(key);
    expectError(await callCommand(token, { key }), 401, 'unauthorized');
  }
  // Lo que se observa desde afuera: ningún comando quedó anotado en la base.
  expect(await countCommands(keys)).toBe(0);
});

test.fails('HU-GEN-001 · Errores sin detalles internos (RNF-VAL-001, regla 4)', async () => {
  for (const [token, code] of [
    [backup, 'forbidden'],
    [ana.aal1, 'mfa_required'],
  ] as const) {
    const reply = await callCommand(token);
    expectError(reply, 403, code);
    expect(reply.text).not.toMatch(
      /user_roles|has_role|staff_requires_aal2|custom_access_token_hook/i,
    );
  }
});
