// Asunto en portugués. cspell:ignore Seu código
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import * as db from './support/database.ts';
import { readEdgeLogs } from './support/edge-logs.ts';
import { readMail } from './support/mailbox.ts';
import {
  expectError,
  expectRateLimited,
  newForm,
  register,
  uniqueSuffix,
} from './support/registration.ts';
import {
  expectCodeInvalid,
  expectCodeSent,
  expectInvalidBody,
  expectUnverified,
  expectVerified,
  inGroups,
  newAccounts,
  requestCode,
  requestCodeAtAge,
  requestFiveCodes,
  sendFiveWrongCodes,
  sentCode,
  verify,
  wrongCode,
} from './support/verification.ts';

// Leen el buzón y cambian la base varias veces.
const SLOW = { timeout: 90_000 };

// Las cuentas se crean fuera de las pruebas: si el registro falla, falla el archivo entero, y
// `test.fails` no lo esconde. Cada prueba usa la suya.
const accounts = await newAccounts([
  'correct',
  'singleUse',
  'minutes9',
  'minutes10',
  'minutes11',
  'wrong',
  'fifthWrong',
  'afterFive',
  'newCode',
  'seconds30',
  'seconds59',
  'seconds60',
  'sixth',
  'fiveCodes',
  'verified',
  'noSession',
  'ownEmail',
  'sameKey',
  'failure',
  'trimmed',
  'audit',
  'timing',
]);
const bia = await register({ ...newForm(), locale: 'pt' });

test.fails('HU-CUE-002 · Código correcto', SLOW, async () => {
  const ana = accounts.correct;
  const { code } = await sentCode(ana);
  await expectUnverified(ana);
  await expectVerified(await verify(ana, { code }), ana);
  expectError(await verify(ana, { code }), 409, 'email_already_verified');
});

test.fails('HU-CUE-002 · El código es de un solo uso', SLOW, async () => {
  const ana = accounts.singleUse;
  const { code } = await sentCode(ana);
  await expectVerified(await verify(ana, { code }), ana);
  expectError(await verify(ana, { code }), 409, 'email_already_verified');
});

for (const [minutes, ana] of [
  [9, accounts.minutes9],
  [10, accounts.minutes10],
  [11, accounts.minutes11],
] as const) {
  test.fails(`HU-CUE-002 · Vencimiento a los 10 min · ${String(minutes)}`, SLOW, async () => {
    const { code } = await sentCode(ana, minutes * 60);
    const reply = await verify(ana, { code });
    if (minutes < 10) {
      await expectVerified(reply, ana);
    } else {
      expectError(reply, 410, 'code_expired');
      await expectUnverified(ana);
    }
  });
}

test.fails('HU-CUE-002 · Código incorrecto', SLOW, async () => {
  const ana = accounts.wrong;
  const { code } = await sentCode(ana);
  expectCodeInvalid(await verify(ana, { code: wrongCode(code) }), 4);
  await expectUnverified(ana);
});

test.fails('HU-CUE-002 · Quinto código incorrecto', SLOW, async () => {
  const ana = accounts.fifthWrong;
  const { code } = await sentCode(ana);
  await sendFiveWrongCodes(ana, code);
  expectError(await verify(ana, { code }), 410, 'code_attempts_exceeded');
  await expectUnverified(ana);
});

test.fails('HU-CUE-002 · Código correcto después de 5 incorrectos', SLOW, async () => {
  const ana = accounts.afterFive;
  const mail = await sentCode(ana);
  await sendFiveWrongCodes(ana, mail.code);
  expectError(await verify(ana, { code: mail.code }), 410, 'code_attempts_exceeded');
  await expectUnverified(ana);
  // Con un código nuevo sí puede.
  expectCodeSent(await requestCode(ana));
  const { code } = await readMail(ana.email, mail);
  await expectVerified(await verify(ana, { code }), ana);
});

test.fails('HU-CUE-002 · Pedir un código nuevo', SLOW, async () => {
  const ana = accounts.newCode;
  const mail = await sentCode(ana, 61);
  const before = await db.countVerificationRequests(ana.email);
  expectCodeSent(await requestCode(ana));
  expect(await db.countVerificationRequests(ana.email)).toBe(before + 1);
  const { code, subject } = await readMail(ana.email, mail);
  expect(subject).toBe('Tu código de Katinails');
  expectCodeInvalid(await verify(ana, { code: mail.code }), 4);
  await expectVerified(await verify(ana, { code }), ana);
});

for (const [seconds, retryAfter, ana] of [
  [30, 30, accounts.seconds30],
  [59, 1, accounts.seconds59],
  [60, 0, accounts.seconds60],
] as const) {
  test.fails(`HU-CUE-002 · Espera de 60 s entre códigos · ${String(seconds)}`, SLOW, async () => {
    const before = await db.countVerificationRequests(ana.email);
    const reply = await requestCodeAtAge(ana, seconds);
    if (retryAfter === 0) expectCodeSent(reply);
    else expectError(reply, 429, 'resend_too_soon', { retryAfter });
    const sent = retryAfter === 0 ? 1 : 0;
    expect(await db.countVerificationRequests(ana.email)).toBe(before + sent);
  });
}

test.fails('HU-CUE-002 · Hasta 5 códigos nuevos por hora', SLOW, async () => {
  const ana = accounts.sixth;
  const first = await requestFiveCodes(ana);
  await db.setCodeAge(ana.accountId, 61);
  const count = await db.countVerificationRequests(ana.email);
  const before = Date.now();
  const reply = await requestCode(ana);
  const after = Date.now();
  expectRateLimited(reply);
  // La hora corre desde que la API aceptó el primer pedido, entre `first.before` y `first.after`.
  const { retryAfter } = reply.body as { retryAfter: number };
  expect(retryAfter).toBeGreaterThanOrEqual(3600 - Math.ceil((after - first.before) / 1000));
  expect(retryAfter).toBeLessThanOrEqual(3600 - Math.floor((before - first.after) / 1000));
  expect(await db.countVerificationRequests(ana.email)).toBe(count);
});

test.fails('HU-CUE-002 · El código del registro no cuenta como pedido', SLOW, async () => {
  const ana = accounts.fiveCodes;
  const before = await db.countVerificationRequests(ana.email);
  await requestFiveCodes(ana);
  expect(await db.countVerificationRequests(ana.email)).toBe(before + 5);
});

test.fails('HU-CUE-002 · Correo ya verificado', SLOW, async () => {
  const ana = accounts.verified;
  // El código ya tiene 2 min: la espera de 60 s no tapa este error.
  const { code } = await sentCode(ana);
  await expectVerified(await verify(ana, { code }), ana);
  const before = await db.countVerificationRequests(ana.email);
  expectError(await requestCode(ana), 409, 'email_already_verified');
  expect(await db.countVerificationRequests(ana.email)).toBe(before);
});

test.fails('HU-CUE-002 · Idioma del correo (RF-GEN-005, regla 5)', SLOW, async () => {
  const mail = await sentCode(bia);
  expectCodeSent(await requestCode(bia));
  const { subject } = await readMail(bia.email, mail);
  expect(subject).toBe('Seu código da Katinails');
});

// Calidad y seguridad
test.fails('HU-CUE-002 · Sin sesión (RNF-SES-001, regla 6)', SLOW, async () => {
  const ana = accounts.noSession;
  expectError(await verify(null, { code: '123456' }), 401, 'unauthorized');
  expectError(await requestCode(null), 401, 'unauthorized');
  // Con sesión, los dos comandos existen y responden otra cosa.
  expectError(await verify(ana, {}), 400, 'validation_failed', { fields: ['code'] });
  await db.setCodeAge(ana.accountId, 5);
  const retryAfter = expect.any(Number) as unknown;
  expectError(await requestCode(ana), 429, 'resend_too_soon', { retryAfter });
});

test.fails('HU-CUE-002 · Solo su propio correo (RNF-VAL-001, regla 3)', SLOW, async () => {
  const ana = accounts.ownEmail;
  const { code } = await sentCode(ana);
  const email = `otra.${uniqueSuffix()}@correo.com`;
  const before = await db.countVerificationRequests(ana.email);
  expectInvalidBody(await requestCode(ana, { email }));
  expectInvalidBody(await verify(ana, { code, email }));
  await expectUnverified(ana);
  expect(await db.countVerificationRequests(ana.email)).toBe(before);
  expect(await db.countVerificationRequests(email)).toBe(0);
});

test.fails(
  'HU-CUE-002 · Doble envío del código con la misma llave (RNF-VAL-001, regla 6)',
  SLOW,
  async () => {
    const ana = accounts.sameKey;
    const { code } = await sentCode(ana);
    const key = randomUUID();
    const first = await verify(ana, { code: wrongCode(code) }, key);
    expectCodeInvalid(first, 4);
    const second = await verify(ana, { code: wrongCode(code) }, key);
    expect(second.status).toBe(first.status);
    expect(second.text).toBe(first.text);
    // Con otra llave, el siguiente es apenas el segundo intento.
    expectCodeInvalid(await verify(ana, { code: wrongCode(code, 2) }), 3);
  },
);

test.fails('HU-CUE-002 · Errores sin detalles internos (RNF-VAL-001, regla 4)', SLOW, async () => {
  const ana = accounts.failure;
  const { code } = await sentCode(ana);
  await db.whileVerificationFails(ana.email, async (exceptionText) => {
    const reply = await verify(ana, { code });
    expectError(reply, 500, 'internal_error');
    expect(reply.text).not.toContain(exceptionText);
    expect(reply.text).not.toMatch(
      /insert|select|update|profile|email_codes|outbox|public\.|private\.|stack|\.ts\b/i,
    );
  });
  await expectUnverified(ana);
  // Sin la falla, el mismo código sirve: el error era de la base.
  await expectVerified(await verify(ana, { code }), ana);
});

test.fails('HU-CUE-002 · Respuesta recortada (RNF-SEG-001, regla 6)', SLOW, async () => {
  const ana = accounts.trimmed;
  const { code } = await sentCode(ana);
  const reply = await verify(ana, { code });
  expect(reply.status, reply.text).toBe(200);
  expect(reply.text).toBe('{"emailVerified":true}');
});

test.fails('HU-CUE-002 · Auditoría sin datos personales', SLOW, async () => {
  const ana = accounts.audit;
  const { code } = await sentCode(ana);
  const reply = await verify(ana, { code });
  await expectVerified(reply, ana);
  const rows = await db.readVerificationAudit(ana.accountId);
  expect(rows.map((row) => row.request_id)).toEqual([reply.headers.get('x-request-id')]);
  const content = JSON.stringify(rows[0]?.content);
  expect(content).toContain('email_verified');
  expect(content).not.toContain(ana.email);
  expect(content).not.toContain(code);
});

test.fails(
  'HU-CUE-002 · Tiempo de respuesta (RNF-BD-001, regla 3)',
  { timeout: 300_000 },
  async () => {
    // Si la ruta no existe, falla antes de preparar las 50 cuentas.
    const probe = await verify(accounts.timing, {});
    expectError(probe, 400, 'validation_failed', { fields: ['code'] });
    const ready = await inGroups(50, async () => {
      const account = await register(newForm());
      return { account, code: (await readMail(account.email)).code };
    });
    const since = new Date(Date.now() - 1000);
    const requestIds: string[] = [];
    for (const { account, code } of ready) {
      const reply = await verify(account, { code });
      expect(reply.status, reply.text).toBe(200);
      requestIds.push(String(reply.headers.get('x-request-id')));
    }
    const { requests } = await readEdgeLogs(since, requestIds);
    expect(requests).toHaveLength(50);
    const own = requests.map((log) => log.duration_ms - log.external_ms).sort((a, b) => a - b);
    const p95 = own[Math.ceil(own.length * 0.95) - 1];
    expect(p95).toBeGreaterThan(0);
    expect(p95).toBeLessThan(300);
  },
);
