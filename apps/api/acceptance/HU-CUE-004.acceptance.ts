// cspell:ignore reusado
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect, test } from 'vitest';
import { signIn } from './support/auth.ts';
import { countCommands } from './support/database.ts';
import { expectNoRefresh, logout, rotate } from './support/logout.ts';
import { expectError, newForm, register } from './support/registration.ts';
import { callCommand, signWithLocalKey } from './support/sessions.ts';

// Las sesiones y los tokens se preparan fuera de las pruebas: si algo de esto falla, falla el
// archivo entero, y `test.fails` no lo esconde. El registro ya deja una sesión abierta.
const twoPhones = newForm();
const [closed, otherPhone, expiring, reused] = await Promise.all([
  register(newForm()),
  register(twoPhones),
  register(newForm()),
  register(newForm()),
]);
const firstPhone = await signIn(twoPhones);

const now = Math.floor(Date.now() / 1000);
const [current, expired] = await Promise.all([
  signWithLocalKey(expiring.session.access_token),
  signWithLocalKey(expiring.session.access_token, { iat: now - 7260, exp: now - 3660 }),
]);
// El mismo token, sin vencer, sí pasa: la ruta no existe y responde 404.
expectError(await callCommand(current), 404, 'not_found');

// Supabase Auth tolera un token repetido durante 10 s (`refresh_token_reuse_interval`).
const PAST_REUSE_INTERVAL = 11_000;

// Ya pasa: lo hace Supabase Auth.
test('HU-CUE-004 · Cerrar sesión revoca la sesión en el servidor (RNF-SES-001, regla 3)', async () => {
  const { access_token, refresh_token } = closed.session;
  await logout(access_token);
  await expectNoRefresh(refresh_token, 'refresh_token_not_found');
});

// Ya pasa: lo hace Supabase Auth.
test('HU-CUE-004 · Cerrar sesión no toca las otras sesiones', async () => {
  await logout(firstPhone);
  await rotate(otherPhone.session.refresh_token);
});

test.fails('HU-CUE-004 · Token de acceso vencido', async () => {
  const key = randomUUID();
  expectError(await callCommand(expired, { key }), 401, 'session_expired');
  // Lo que se observa desde afuera: el comando no quedó anotado en la base.
  expect(await countCommands([key])).toBe(0);
});

// Calidad y seguridad
// Ya pasa: lo hace Supabase Auth.
test(
  'HU-CUE-004 · Token de renovación reusado (RNF-SES-001, regla 2)',
  { timeout: 60_000 },
  async () => {
    const first = reused.session.refresh_token;
    // Dos renovaciones: el token anterior al vigente se tolera siempre, y este ya no lo es.
    const second = await rotate(first);
    await sleep(PAST_REUSE_INTERVAL);
    const latest = await rotate(second);
    await expectNoRefresh(first, 'refresh_token_already_used');
    // La sesión quedó revocada: tampoco sirve su último token, que nadie había usado.
    await sleep(PAST_REUSE_INTERVAL);
    await expectNoRefresh(latest, 'refresh_token_already_used');
  },
);
