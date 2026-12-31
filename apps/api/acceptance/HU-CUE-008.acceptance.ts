import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import {
  publishLegalVersion,
  readAccount,
  whileAcceptanceFails,
} from './support/database.ts';
import { readEdgeLogs } from './support/edge-logs.ts';
import {
  acceptLegal,
  expectAccepted,
  expectHistory,
  expectOutdated,
  newVersion,
  p95,
  readPending,
  whilePublished,
} from './support/legal.ts';
import { expectSaved, saveLocale } from './support/locale.ts';
import { expectError, expectRateLimited, newForm, register } from './support/registration.ts';
import { expectInvalidBody, inGroups, newAccounts } from './support/verification.ts';

// Publicar y quitar versiones tarda, y una prueba que vence no deja de correr: borraría las versiones
// de la siguiente.
const SLOW = { timeout: 90_000 };

const TERMS = { document: 'terms', version: '3.1.0' } as const;
const PRIVACY = { document: 'privacy', version: '3.1.0' } as const;
// Lo que toda cuenta acepta al registrarse.
const INITIAL = ['privacy 3.0.0', 'terms 3.0.0'];
const WITH_NEW_TERMS = [...INITIAL, 'terms 3.1.0'];

// Las cuentas se crean fuera de las pruebas: si el registro falla, falla el archivo entero, y
// `test.fails` no lo esconde. Cada prueba usa la suya. Las versiones se publican dentro de cada prueba.
const accounts = await newAccounts([
  'pending',
  'accepts',
  'history',
  'both',
  'outdated',
  'unknown',
  'twice',
  'extraField',
  'sameKey',
  'limit',
  'failure',
]);
const timingAccounts = await inGroups(25, () => register(newForm()));

/** Corre la prueba con los Términos "3.1.0" recién publicados. */
const withNewTerms = (action: () => Promise<void>) =>
  whilePublished([newVersion('terms', '3.1.0')], action);

test.fails('HU-CUE-008 · Documentos pendientes', SLOW, async () => {
  const terms = newVersion('terms', '3.1.0');
  await whilePublished([terms], async () => {
    expect(await readPending(accounts.pending)).toStrictEqual([terms]);
  });
});

test.fails('HU-CUE-008 · Aceptar la versión nueva (RF-CUE-005, regla 3)', SLOW, async () => {
  const lucia = accounts.accepts;
  // Se registró en español: el idioma del registro sale del perfil, no de la aceptación anterior.
  expectSaved(await saveLocale(lucia, { locale: 'en' }), 'en');
  await withNewTerms(async () => {
    expect(await readPending(lucia)).toHaveLength(1);
    expectAccepted(await acceptLegal(lucia, [TERMS]), [TERMS]);
    const { acceptances } = await readAccount(lucia.accountId);
    expect(acceptances).toHaveLength(3);
    expect(acceptances[2]).toMatchObject({ ...TERMS, locale: 'en', recent: true });
    // Solo estos tres datos: nunca el `User-Agent` completo.
    expect(acceptances[2]?.device).toStrictEqual({
      type: 'mobile',
      os: 'Android',
      browser: 'Firefox',
    });
    expect(await readPending(lucia)).toEqual([]);
  });
});

test.fails('HU-CUE-008 · Historial de versiones (RF-CUE-005, regla 5)', SLOW, async () => {
  const lucia = accounts.history;
  const before = await readAccount(lucia.accountId);
  await withNewTerms(async () => {
    expectAccepted(await acceptLegal(lucia, [TERMS]), [TERMS]);
  });
  await expectHistory(lucia, WITH_NEW_TERMS);
  // La aceptación de "3.0.0" conserva su fecha.
  const after = await readAccount(lucia.accountId);
  const dates = ({ acceptances }: typeof after) => acceptances.map((row) => row.accepted_at);
  expect(dates(after).slice(0, 2)).toEqual(dates(before));
});

test.fails('HU-CUE-008 · Dos documentos nuevos a la vez', SLOW, async () => {
  const lucia = accounts.both;
  const versions = [newVersion('terms', '3.1.0'), newVersion('privacy', '3.1.0')];
  await whilePublished(versions, async () => {
    expect(await readPending(lucia)).toHaveLength(2);
    expectAccepted(await acceptLegal(lucia, [TERMS, PRIVACY]), [TERMS, PRIVACY]);
    expect(await readPending(lucia)).toEqual([]);
  });
  await expectHistory(lucia, ['privacy 3.0.0', 'privacy 3.1.0', 'terms 3.0.0', 'terms 3.1.0']);
});

test.fails('HU-CUE-008 · Aceptar una versión que ya no es la vigente', SLOW, async () => {
  const lucia = accounts.outdated;
  await withNewTerms(async () => {
    await publishLegalVersion(newVersion('terms', '3.2.0'));
    expectOutdated(await acceptLegal(lucia, [TERMS]));
  });
  await expectHistory(lucia, INITIAL);
});

test.fails('HU-CUE-008 · Aceptar una versión que no existe', SLOW, async () => {
  const lucia = accounts.unknown;
  await withNewTerms(async () => {
    expectOutdated(await acceptLegal(lucia, [{ document: 'terms', version: '9.9.9' }]));
  });
  await expectHistory(lucia, INITIAL);
});

test.fails('HU-CUE-008 · Aceptar dos veces la misma versión', SLOW, async () => {
  const lucia = accounts.twice;
  await withNewTerms(async () => {
    // Cada envío lleva una llave nueva.
    expectAccepted(await acceptLegal(lucia, [TERMS]), [TERMS]);
    expectAccepted(await acceptLegal(lucia, [TERMS]), [TERMS]);
  });
  await expectHistory(lucia, WITH_NEW_TERMS);
});

// Calidad y seguridad
test.fails(
  'HU-CUE-008 · La fecha la pone el servidor (RNF-VAL-001, regla 3)',
  SLOW,
  async () => {
    const lucia = accounts.extraField;
    const extra = { acceptedAt: '2020-01-01T00:00:00.000Z' };
    await withNewTerms(async () => {
      expectInvalidBody(await acceptLegal(lucia, [TERMS], { extra }));
      expectInvalidBody(await acceptLegal(lucia, [{ ...TERMS, ...extra }]));
      await expectHistory(lucia, INITIAL);
      // Sin el campo, el mismo envío sí se acepta: el comando existe.
      expectAccepted(await acceptLegal(lucia, [TERMS]), [TERMS]);
    });
  },
);

test.fails(
  'HU-CUE-008 · Doble envío con la misma llave (RNF-VAL-001, regla 6)',
  SLOW,
  async () => {
    const lucia = accounts.sameKey;
    const key = randomUUID();
    await withNewTerms(async () => {
      const first = await acceptLegal(lucia, [TERMS], { key });
      expectAccepted(first, [TERMS]);
      // Otra versión en medio: si el reintento se ejecutara de nuevo, daría "legal_version_outdated".
      await publishLegalVersion(newVersion('terms', '3.2.0'));
      const retry = await acceptLegal(lucia, [TERMS], { key });
      expect(retry.status).toBe(first.status);
      expect(retry.text).toBe(first.text);
    });
    await expectHistory(lucia, WITH_NEW_TERMS);
  },
);

test.fails('HU-CUE-008 · Límite general (RNF-ABU-001, regla 1)', SLOW, async () => {
  const lucia = accounts.limit;
  await withNewTerms(async () => {
    // El límite de una sesión suma todos sus comandos.
    await inGroups(60, async () => {
      expectSaved(await saveLocale(lucia, { locale: 'en' }), 'en');
    });
    expectRateLimited(await acceptLegal(lucia, [TERMS]));
  });
  await expectHistory(lucia, INITIAL);
});

test.fails(
  'HU-CUE-008 · Errores sin detalles internos (RNF-VAL-001, regla 4)',
  SLOW,
  async () => {
    const lucia = accounts.failure;
    await withNewTerms(async () => {
      await whileAcceptanceFails(lucia.accountId, async (exceptionText) => {
        const reply = await acceptLegal(lucia, [TERMS]);
        expectError(reply, 500, 'internal_error');
        expect(reply.text).not.toContain(exceptionText);
        await expectHistory(lucia, INITIAL);
      });
      expectAccepted(await acceptLegal(lucia, [TERMS]), [TERMS]);
    });
    await expectHistory(lucia, WITH_NEW_TERMS);
  },
);

test.fails('HU-CUE-008 · Tiempo de respuesta (RNF-BD-001, regla 3)', SLOW, async () => {
  const versions = [newVersion('terms', '3.1.0'), newVersion('privacy', '3.1.0')];
  await whilePublished(versions, async () => {
    // Lectura de calentamiento. Con los dos pendientes, los 50 envíos guardan un registro nuevo.
    for (const lucia of timingAccounts) expect(await readPending(lucia)).toHaveLength(2);

    const since = new Date(Date.now() - 1000);
    const requestIds: string[] = [];
    const readTimes: number[] = [];
    for (const lucia of timingAccounts) {
      for (const [document, left] of [
        [TERMS, 1],
        [PRIVACY, 0],
      ] as const) {
        const reply = await acceptLegal(lucia, [document]);
        expectAccepted(reply, [document]);
        requestIds.push(String(reply.headers.get('x-request-id')));
        const start = performance.now();
        const pending = await readPending(lucia);
        readTimes.push(performance.now() - start);
        expect(pending).toHaveLength(left);
      }
    }

    const { requests } = await readEdgeLogs(since, requestIds);
    expect(requests).toHaveLength(50);
    const commandP95 = p95(requests.map((log) => log.duration_ms));
    expect(commandP95).toBeGreaterThan(0);
    expect(commandP95).toBeLessThan(300);
    // La consulta no pasa por la función: se mide desde aquí.
    expect(p95(readTimes)).toBeLessThan(150);
  });
});
