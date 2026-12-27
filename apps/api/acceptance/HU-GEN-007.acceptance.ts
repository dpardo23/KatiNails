import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { readEdgeLogs } from './support/edge-logs.ts';
import { expectLocale, expectSaved, saveLocale } from './support/locale.ts';
import { expectError, expectRateLimited, newForm, register } from './support/registration.ts';
import { expectInvalidBody, inGroups, newAccounts } from './support/verification.ts';

// Pruebas con muchos envíos seguidos.
const SLOW = { timeout: 90_000 };

// Las cuentas se crean fuera de las pruebas: si el registro falla, falla el archivo entero, y
// `test.fails` no lo esconde. Cada prueba usa la suya. Todas empiezan en español.
const accounts = await newAccounts([
  'chosen',
  'en',
  'pt',
  'fr',
  'ptBr',
  'empty',
  'extraField',
  'otherClient',
  'noSession',
  'sameKey',
  'limit',
  'timing',
]);
// Para el ejemplo "es": de español a español no se vería ningún cambio.
const inPortuguese = await register({ ...newForm(), locale: 'pt' });

test.fails('HU-GEN-007 · Guardar el idioma elegido', async () => {
  const lucia = accounts.chosen;
  expectSaved(await saveLocale(lucia, { locale: 'en' }), 'en');
  await expectLocale(lucia, 'en');
});

for (const [locale, lucia] of [
  ['es', inPortuguese],
  ['en', accounts.en],
  ['pt', accounts.pt],
] as const) {
  test.fails(`HU-GEN-007 · Solo los tres idiomas · ${locale}`, async () => {
    expectSaved(await saveLocale(lucia, { locale }), locale);
    await expectLocale(lucia, locale);
  });
}

for (const [example, locale, lucia] of [
  ['fr', 'fr', accounts.fr],
  ['pt-BR', 'pt-BR', accounts.ptBr],
  ['(vacío)', '', accounts.empty],
] as const) {
  test.fails(`HU-GEN-007 · Solo los tres idiomas · ${example}`, async () => {
    expectInvalidBody(await saveLocale(lucia, { locale }));
    await expectLocale(lucia, 'es');
  });
}

test.fails('HU-GEN-007 · Campos que nunca vienen del teléfono', async () => {
  const { extraField: lucia, otherClient } = accounts;
  const body = { locale: 'en', userId: otherClient.accountId };
  expectInvalidBody(await saveLocale(lucia, body));
  await expectLocale(lucia, 'es');
  await expectLocale(otherClient, 'es');
});

test.fails('HU-GEN-007 · Sin sesión', async () => {
  const lucia = accounts.noSession;
  expectError(await saveLocale(null, { locale: 'en' }), 401, 'unauthorized');
  await expectLocale(lucia, 'es');
  // Con sesión, el mismo envío sí se guarda: el comando existe.
  expectSaved(await saveLocale(lucia, { locale: 'en' }), 'en');
});

test.fails('HU-GEN-007 · Doble envío con la misma llave', async () => {
  const lucia = accounts.sameKey;
  const key = randomUUID();
  const first = await saveLocale(lucia, { locale: 'en' }, key);
  expectSaved(first, 'en');
  // Otro cambio en medio: si el reintento guardara de nuevo, la cuenta volvería a "en".
  expectSaved(await saveLocale(lucia, { locale: 'pt' }), 'pt');
  const retry = await saveLocale(lucia, { locale: 'en' }, key);
  expect(retry.status).toBe(first.status);
  expect(retry.text).toBe(first.text);
  await expectLocale(lucia, 'pt');
});

// Calidad y seguridad
test.fails('HU-GEN-007 · Límite de uso (RNF-ABU-001, regla 1)', SLOW, async () => {
  const lucia = accounts.limit;
  // Los 60 guardan lo mismo: el idioma final no depende del orden de llegada.
  await inGroups(60, async () => {
    expectSaved(await saveLocale(lucia, { locale: 'en' }), 'en');
  });
  const reply = await saveLocale(lucia, { locale: 'pt' });
  expectRateLimited(reply);
  // La ventana de este límite es de un minuto.
  expect((reply.body as { retryAfter: number }).retryAfter).toBeLessThanOrEqual(60);
  await expectLocale(lucia, 'en');
});

test.fails('HU-GEN-007 · Tiempo de respuesta (RNF-BD-001, regla 3)', SLOW, async () => {
  const lucia = accounts.timing;
  // Si la ruta no existe, falla antes de los 50 envíos.
  expectInvalidBody(await saveLocale(lucia, {}));
  const since = new Date(Date.now() - 1000);
  const requestIds: string[] = [];
  // Con la sonda suman 51: no llegan al límite de 60 por minuto.
  for (let count = 1; count <= 50; count += 1) {
    const locale = count % 2 === 0 ? 'pt' : 'en';
    const reply = await saveLocale(lucia, { locale });
    expectSaved(reply, locale);
    requestIds.push(String(reply.headers.get('x-request-id')));
  }
  const { requests } = await readEdgeLogs(since, requestIds);
  expect(requests).toHaveLength(50);
  // Tiempo completo: este comando no llama a otros servicios.
  const durations = requests.map((log) => log.duration_ms).sort((a, b) => a - b);
  const p95 = durations[Math.ceil(durations.length * 0.95) - 1];
  expect(p95).toBeGreaterThan(0);
  expect(p95).toBeLessThan(300);
});
