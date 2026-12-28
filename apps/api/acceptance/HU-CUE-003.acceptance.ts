import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { authUser } from './support/auth.ts';
import * as db from './support/database.ts';
import { readEdgeLogs } from './support/edge-logs.ts';
import { expectError, uniqueIp, uniqueSuffix } from './support/registration.ts';
import { readClaims } from './support/sessions.ts';
import {
  WRONG,
  enter,
  expectEntered,
  expectInvalidCredentials,
  expectNoSignIn,
  expectWait,
  failTimes,
} from './support/sign-in.ts';
import { expectVerified, newAccounts, sentCode, verify } from './support/verification.ts';

// Varios intentos seguidos y cambios en la base.
const SLOW = { timeout: 90_000 };

// Las cuentas se crean fuera de las pruebas: si el registro falla, falla el archivo entero, y
// `test.fails` no lo esconde. Cada prueba usa la suya. El registro ya deja una sesión abierta.
const accounts = await newAccounts([
  'correct',
  'otherCase',
  'wrongPassword',
  'unverified',
  'captcha',
  'fails5',
  'fails6',
  'fails7',
  'fails8',
  'fails9',
  'fails12',
  'fourFails',
  'afterWait',
  'duringWait',
  'byIp',
  'byEmail',
  'reset',
  'hourLater',
  'role',
  'sameError',
  'withoutAuth',
  'extraField',
  'notLogged',
  'failure',
]);
// La única con el correo verificado: las demás entran con `emailVerified: false`.
const { code } = await sentCode(accounts.correct);
await expectVerified(await verify(accounts.correct, { code }), accounts.correct);

/** Un correo que no tiene cuenta. */
const unknownEmail = () => `nadie.${uniqueSuffix()}@correo.com`;

test.fails('HU-CUE-003 · Datos correctos', async () => {
  const ana = accounts.correct;
  const before = await db.readSignIns(ana.accountId);
  const token = expectEntered(await enter(ana.email), ana, true);
  expect(await authUser(token)).toEqual({ status: 200, id: ana.accountId });
  const after = await db.readSignIns(ana.accountId);
  expect(after.sessions).toBe(before.sessions + 1);
  expect(Date.parse(after.last_sign_in_at)).toBeGreaterThan(Date.parse(before.last_sign_in_at));
});

test.fails('HU-CUE-003 · Correo con otra escritura', async () => {
  const ana = accounts.otherCase;
  const email = ana.email.replace('ana.perez', 'Ana.Perez').replace('gmail', 'Gmail');
  expectEntered(await enter(email), ana);
});

test.fails('HU-CUE-003 · Error genérico (RF-CUE-002, regla 2) · ana@correo.com', async () => {
  const ana = accounts.wrongPassword;
  await expectNoSignIn(ana, async () => {
    expectInvalidCredentials(await enter(ana.email, WRONG));
  });
});

test.fails('HU-CUE-003 · Error genérico (RF-CUE-002, regla 2) · nadie@correo.com', async () => {
  expectInvalidCredentials(await enter(unknownEmail()));
});

test.fails('HU-CUE-003 · Correo sin verificar', async () => {
  const ana = accounts.unverified;
  expectEntered(await enter(ana.email), ana, false);
});

test.fails('HU-CUE-003 · Sin token de Turnstile (RNF-ABU-001, regla 4)', async () => {
  const ana = accounts.captcha;
  await expectNoSignIn(ana, async () => {
    // Sin el campo, vacío y más largo que el máximo de Cloudflare (2048 caracteres).
    for (const turnstileToken of [undefined, '', 'X'.repeat(2049)]) {
      expectError(await enter(ana.email, { turnstileToken }), 400, 'captcha_failed');
    }
  });
});

for (const [fails, wait, ana] of [
  [5, 30, accounts.fails5],
  [6, 60, accounts.fails6],
  [7, 120, accounts.fails7],
  [8, 300, accounts.fails8],
  [9, 900, accounts.fails9],
  [12, 900, accounts.fails12],
] as const) {
  test.fails(
    `HU-CUE-003 · Esperas desde el 5.º fallo (RF-CUE-002, regla 3) · ${String(fails)}`,
    SLOW,
    async () => {
      const last = await failTimes(ana.email, fails);
      // La contraseña es la correcta: si se revisara, entraría.
      await expectNoSignIn(ana, async () => {
        expectWait(await enter(ana.email), last, wait);
      });
    },
  );
}

test.fails('HU-CUE-003 · Cuatro fallos no tienen espera', SLOW, async () => {
  const ana = accounts.fourFails;
  await failTimes(ana.email, 4);
  expectEntered(await enter(ana.email), ana);
});

test.fails('HU-CUE-003 · Pasada la espera', SLOW, async () => {
  const ana = accounts.afterWait;
  await failTimes(ana.email, 5);
  await db.ageSignInFailures(31);
  expectEntered(await enter(ana.email), ana);
});

test.fails('HU-CUE-003 · Contraseña correcta durante la espera', SLOW, async () => {
  const ana = accounts.duringWait;
  const last = await failTimes(ana.email, 5);
  await db.ageSignInFailures(10);
  expectWait(await enter(ana.email), last, 30, 10);
});

test.fails('HU-CUE-003 · Se cuenta por IP', SLOW, async () => {
  const ana = accounts.byIp;
  const ip = uniqueIp();
  let last = await enter(unknownEmail(), {}, ip);
  expectInvalidCredentials(last);
  for (let count = 2; count <= 5; count += 1) {
    last = await enter(unknownEmail(), {}, ip);
    expectInvalidCredentials(last);
  }
  await expectNoSignIn(ana, async () => {
    expectWait(await enter(ana.email, {}, ip), last, 30);
  });
});

test.fails('HU-CUE-003 · Se cuenta por correo', SLOW, async () => {
  const ana = accounts.byEmail;
  // Cada intento sale de otra IP, también el sexto.
  const last = await failTimes(ana.email, 5);
  expectWait(await enter(ana.email, WRONG), last, 30);
});

test.fails('HU-CUE-003 · El contador vuelve a cero al entrar bien', SLOW, async () => {
  const ana = accounts.reset;
  await failTimes(ana.email, 4);
  expectEntered(await enter(ana.email), ana);
  await failTimes(ana.email, 1);
  // Sin volver a cero, ese sería el quinto fallo y aquí habría espera.
  expectEntered(await enter(ana.email), ana);
});

test.fails('HU-CUE-003 · El contador vuelve a cero tras 1 h sin fallos', SLOW, async () => {
  const ana = accounts.hourLater;
  await failTimes(ana.email, 5);
  await db.ageSignInFailures(61 * 60);
  await failTimes(ana.email, 1);
  // Sin volver a cero, ese sería el sexto fallo y aquí habría espera.
  expectEntered(await enter(ana.email), ana);
});

test.fails('HU-CUE-003 · La sesión trae el rol', async () => {
  const ana = accounts.role;
  const token = expectEntered(await enter(ana.email), ana);
  expect(readClaims(token)).toMatchObject({ sub: ana.accountId, user_role: 'client' });
});

// Calidad y seguridad
test.fails(
  'HU-CUE-003 · El error no revela si la cuenta existe (RF-CUE-002, regla 2)',
  async () => {
    const replies = [
      await enter(accounts.sameError.email, WRONG),
      await enter(unknownEmail(), WRONG),
    ];
    replies.forEach(expectInvalidCredentials);
    // El número de solicitud es lo único que cambia.
    const [existing, unknown] = replies.map(({ text, headers }) =>
      text.replace(String(headers.get('x-request-id')), ''),
    );
    expect(unknown).toBe(existing);
  },
);

test.fails('HU-CUE-003 · La espera tampoco revela si la cuenta existe', SLOW, async () => {
  const email = unknownEmail();
  const last = await failTimes(email, 5);
  // La misma comprobación que con una cuenta que existe, en "Esperas desde el 5.º fallo".
  expectWait(await enter(email), last, 30);
});

test.fails('HU-CUE-003 · Durante la espera no se consulta a Supabase Auth', SLOW, async () => {
  const ana = accounts.withoutAuth;
  const last = await failTimes(ana.email, 5);
  await db.ageSignInFailures(10);
  // Con la contraseña correcta, consultar a Auth dejaría una sesión y otra fecha de inicio.
  await expectNoSignIn(ana, async () => {
    expectWait(await enter(ana.email), last, 30, 10);
  });
});

test.fails('HU-CUE-003 · Campos de más (RNF-VAL-001, regla 3)', async () => {
  const ana = accounts.extraField;
  await expectNoSignIn(ana, async () => {
    const reply = await enter(ana.email, { role: 'admin' });
    expectError(reply, 400, 'validation_failed', { fields: ['role'] });
  });
});

// Lo que recibe Sentry no se puede observar en local: aquí se miran los registros y la auditoría.
test.fails('HU-CUE-003 · La contraseña no queda registrada', async () => {
  const ana = accounts.notLogged;
  const password = randomUUID();
  const since = new Date(Date.now() - 1000);
  const reply = await enter(ana.email, { password });
  expectInvalidCredentials(reply);
  const [logs, audit] = await Promise.all([
    readEdgeLogs(since, [String(reply.headers.get('x-request-id'))]),
    db.readAudit(ana.accountId, password),
  ]);
  expect(logs.requests).toHaveLength(1);
  expect(logs.raw).not.toContain(password);
  expect(audit.leaks).toBe(0);
});

test.fails('HU-CUE-003 · Errores sin detalles internos (RNF-VAL-001, regla 4)', SLOW, async () => {
  const ana = accounts.failure;
  await expectNoSignIn(ana, () =>
    db.whileSignInFails(ana.accountId, async (exceptionText) => {
      const reply = await enter(ana.email);
      expectError(reply, 500, 'internal_error');
      expect(reply.text).not.toContain(exceptionText);
      expect(reply.text).not.toMatch(
        /insert|select|update|sessions|sign_in|auth\.|public\.|private\.|stack|\.ts\b/i,
      );
    }),
  );
  // Sin la falla, los mismos datos sirven: el error era de Supabase Auth.
  expectEntered(await enter(ana.email), ana);
});
