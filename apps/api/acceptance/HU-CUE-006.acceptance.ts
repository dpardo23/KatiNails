import { randomInt, randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { authUser, signIn, verifySecondFactor } from './support/auth.ts';
import * as db from './support/database.ts';
import { readEdgeLogs } from './support/edge-logs.ts';
import * as reset from './support/password-reset.ts';
import { NEW_PASSWORD, OLD_PASSWORD } from './support/password-reset.ts';
import { expectError, newForm, register, uniqueSuffix } from './support/registration.ts';
import { callCommand, readClaims } from './support/sessions.ts';
import { enter, expectInvalidCredentials, failTimes } from './support/sign-in.ts';
import {
  expectCodeInvalid,
  expectCodeSent,
  inGroups,
  newAccounts,
} from './support/verification.ts';

// Leen el buzón y cambian la base varias veces.
const SLOW = { timeout: 90_000 };

// Las cuentas se crean fuera de las pruebas: si la preparación falla, falla el archivo entero, y
// `test.fails` no lo esconde. Cada prueba usa la suya.
const accounts = await newAccounts([
  'request',
  'correct',
  'minutes9',
  'minutes10',
  'minutes11',
  'singleUse',
  'fifthWrong',
  'seconds30',
  'seconds60',
  'sixth',
  'newCode',
  'phrase',
  'short',
  'withName',
  'withPhone',
  'tooLong',
  'sessions',
  'previousLogin',
  'google',
  'staff',
  'captcha',
  'notLogged',
  'sameKey',
  'withoutCode',
  'failure',
  'failures',
]);
const timed = await inGroups(20, () => register(newForm()));

// Único: dos clientas no pueden tener el mismo celular.
const nationalPhone = `7${String(randomInt(10_000_000)).padStart(7, '0')}`;
await db.setPhone(accounts.withPhone.accountId, `+591${nationalPhone}`);

await db.makeGoogleOnly(accounts.google);
expectInvalidCredentials(await enter(accounts.google.email));

await db.setRole(accounts.staff.accountId, 'employee');
await verifySecondFactor(await signIn({ email: accounts.staff.email, password: OLD_PASSWORD }));
await db.setRole(accounts.notLogged.accountId, 'employee');

/** Un correo que no tiene cuenta. */
const unknownEmail = () => `nadie.${uniqueSuffix()}@correo.com`;

test.fails('HU-CUE-006 · Pedir el código', SLOW, async () => {
  const { email } = accounts.request;
  const before = await db.countOutbox(email);
  // Solo lee un correo con su asunto y un código de 6 dígitos.
  await reset.askCode(email);
  expect(await db.countOutbox(email)).toBe(before + 1);
});

test.fails('HU-CUE-006 · Correo no registrado (RF-CUE-004, regla 2)', SLOW, async () => {
  const email = unknownEmail();
  expectCodeSent(await reset.requestReset(email));
  expect(await db.countOutbox(email)).toBe(0);
});

test.fails('HU-CUE-006 · Código correcto', SLOW, async () => {
  const ana = accounts.correct;
  const { code } = await reset.askCode(ana.email);
  await db.setCodeAge(ana.accountId, 180);
  reset.expectPasswordChanged(await reset.confirmReset(ana.email, { code }));
  await reset.expectEntersWith(ana, NEW_PASSWORD);
  expectError(await reset.confirmReset(ana.email, { code }), 410, 'code_expired');
});

for (const [minutes, ana] of [
  [9, accounts.minutes9],
  [10, accounts.minutes10],
  [11, accounts.minutes11],
] as const) {
  test.fails(
    `HU-CUE-006 · Vencimiento a los 10 min (RF-CUE-004, regla 1) · ${String(minutes)}`,
    SLOW,
    async () => {
      const { code } = await reset.askCode(ana.email);
      await db.setCodeAge(ana.accountId, minutes * 60);
      const reply = await reset.confirmReset(ana.email, { code });
      if (minutes < 10) reset.expectPasswordChanged(reply);
      else expectError(reply, 410, 'code_expired');
      await reset.expectEntersWith(ana, minutes < 10 ? NEW_PASSWORD : OLD_PASSWORD);
    },
  );
}

test.fails('HU-CUE-006 · El código es de un solo uso', SLOW, async () => {
  const ana = accounts.singleUse;
  const code = await reset.recover(ana.email);
  const again = await reset.confirmReset(ana.email, { code, password: 'lluvia de junio en el puerto' });
  expectError(again, 410, 'code_expired');
  await reset.expectEntersWith(ana, NEW_PASSWORD);
});

test.fails('HU-CUE-006 · Quinto código incorrecto (RF-CUE-004, regla 4)', SLOW, async () => {
  const ana = accounts.fifthWrong;
  const mail = await reset.askCode(ana.email);
  await reset.sendFiveWrongCodes(ana.email, mail.code);
  const reply = await reset.confirmReset(ana.email, { code: mail.code });
  expectError(reply, 410, 'code_attempts_exceeded');
  await reset.expectEntersWith(ana, OLD_PASSWORD);
  // Con un código nuevo sí puede.
  await reset.recover(ana.email, NEW_PASSWORD, mail);
});

for (const [seconds, { email }] of [
  [30, accounts.seconds30],
  [60, accounts.seconds60],
] as const) {
  test.fails(
    `HU-CUE-006 · Espera de 60 s entre códigos (RF-CUE-004, regla 3) · ${String(seconds)}`,
    SLOW,
    async () => {
      expectCodeSent(await reset.requestReset(email));
      const before = await db.countOutbox(email);
      const reply = await reset.requestResetAtAge(email, seconds);
      if (seconds < 60) expectError(reply, 429, 'resend_too_soon', { retryAfter: 60 - seconds });
      else expectCodeSent(reply);
      expect(await db.countOutbox(email)).toBe(before + (seconds < 60 ? 0 : 1));
    },
  );
}

test.fails('HU-CUE-006 · Hasta 5 códigos por hora (RF-CUE-004, regla 3)', SLOW, async () => {
  await reset.expectSixthLimited(accounts.sixth.email);
});

test.fails('HU-CUE-006 · Un código nuevo anula el anterior', SLOW, async () => {
  const ana = accounts.newCode;
  const first = await reset.askCode(ana.email);
  await db.setCodeAge(ana.accountId, 120);
  await reset.setRequestAge(ana.email, 120);
  expectCodeSent(await reset.requestReset(ana.email));
  const { code } = await reset.readResetMail(ana.email, first);
  expectCodeInvalid(await reset.confirmReset(ana.email, { code: first.code }), 4);
  await reset.expectEntersWith(ana, OLD_PASSWORD);
  reset.expectPasswordChanged(await reset.confirmReset(ana.email, { code }));
});

// Las frases cumplen todo lo demás: solo se rechazan por el dato personal.
for (const [example, ana, passwords] of [
  ['sol de mayo en la plaza', accounts.phrase, []],
  ['Ab1!', accounts.short, ['Ab1!']],
  ['ana12345', accounts.withName, ['ana12345', 'tarde de lluvia con Rojas']],
  [
    '71234567ab',
    accounts.withPhone,
    [`${nationalPhone}ab`, `tarde de lluvia ${nationalPhone} azul`],
  ],
  ['(65 letras "a")', accounts.tooLong, ['a'.repeat(65)]],
] as const) {
  test.fails(
    `HU-CUE-006 · Contraseña nueva (RF-PER-002, reglas 1 y 2) · ${example}`,
    SLOW,
    async () => {
      if (passwords.length === 0) {
        await reset.recover(ana.email, example);
        await reset.expectEntersWith(ana, example);
      }
      let mail: Awaited<ReturnType<typeof reset.askCode>> | undefined;
      for (const password of passwords) {
        mail = await reset.askCode(ana.email, mail);
        const reply = await reset.confirmReset(ana.email, { code: mail.code, password });
        expectError(reply, 400, 'validation_failed', { fields: ['password'] });
        await reset.expectEntersWith(ana, OLD_PASSWORD);
      }
    },
  );
}

test.fails(
  'HU-CUE-006 · Se cierran todas las sesiones (RF-CUE-004, regla 5)',
  SLOW,
  async () => {
    const ana = accounts.sessions;
    // El registro ya dejó una sesión: la segunda es la de otro teléfono.
    const phones = [ana.session, await reset.expectEntersWith(ana, OLD_PASSWORD)];
    for (const { access_token } of phones) {
      expect(await authUser(access_token)).toEqual({ status: 200, id: ana.accountId });
    }
    await reset.recover(ana.email);
    expect((await db.readSignIns(ana.accountId)).sessions).toBe(0);
    for (const { access_token, refresh_token } of phones) {
      expect(await authUser(access_token)).toEqual({ status: 403 });
      const refreshed = await reset.refreshSession(refresh_token);
      expect(refreshed).toEqual({ status: 400, error: 'refresh_token_not_found' });
    }
    await reset.expectEntersWith(ana, NEW_PASSWORD);
  },
);

test.fails('HU-CUE-006 · La contraseña anterior deja de servir', SLOW, async () => {
  const ana = accounts.previousLogin;
  await reset.expectEntersWith(ana, OLD_PASSWORD);
  await reset.recover(ana.email);
  expectInvalidCredentials(await enter(ana.email, { password: OLD_PASSWORD }));
});

// En local no hay Google: se comprueba que su identidad sigue vinculada, no la entrada con Google.
test.fails('HU-CUE-006 · Cuenta que solo entra con Google', SLOW, async () => {
  const lia = accounts.google;
  const identities = await db.readGoogleIdentities(lia.accountId);
  expect(identities).toHaveLength(1);
  await reset.recover(lia.email);
  await reset.expectEntersWith(lia, NEW_PASSWORD);
  expect(await db.readGoogleIdentities(lia.accountId)).toEqual(identities);
});

test.fails(
  'HU-CUE-006 · Personal que recupera su contraseña (RF-CUE-007, regla 8)',
  SLOW,
  async () => {
    const eva = accounts.staff;
    await reset.recover(eva.email);
    const { access_token } = await reset.expectEntersWith(eva, NEW_PASSWORD);
    expect(readClaims(access_token)).toMatchObject({ aal: 'aal1', user_role: 'employee' });
    expectError(await callCommand(access_token), 403, 'mfa_required');
  },
);

test.fails('HU-CUE-006 · Sin token de Turnstile (RNF-ABU-001, regla 4)', SLOW, async () => {
  const { email } = accounts.captcha;
  await reset.expectNoMail(email, async () => {
    // Sin el campo, vacío y más largo que el máximo de Cloudflare (2048 caracteres).
    for (const turnstileToken of [undefined, '', 'X'.repeat(2049)]) {
      expectError(await reset.requestReset(email, { turnstileToken }), 400, 'captcha_failed');
      const confirmed = await reset.confirmReset(email, { code: '123456', turnstileToken });
      expectError(confirmed, 400, 'captcha_failed');
    }
  });
});

test.fails('HU-CUE-006 · El contador de fallos vuelve a cero', SLOW, async () => {
  const ana = accounts.failures;
  const { code } = await reset.askCode(ana.email);
  await failTimes(ana.email, 5);
  // Se mira el contador y no la espera: HU-CUE-003 corre a la vez y envejece los de todas las cuentas.
  const bucket = await reset.bucketOf('create_session', 'email', ana.email);
  expect(await db.readSignInFailures(bucket)).toBeGreaterThan(0);
  reset.expectPasswordChanged(await reset.confirmReset(ana.email, { code }));
  expect(await db.readSignInFailures(bucket)).toBe(0);
  await reset.expectEntersWith(ana, NEW_PASSWORD);
});

// Calidad y seguridad
test.fails(
  'HU-CUE-006 · Misma respuesta y mismo tiempo exista o no la cuenta (RF-CUE-004, regla 2)',
  SLOW,
  async () => {
    // La primera solicitud despierta la función: no se mide.
    expectCodeSent(await reset.requestReset(unknownEmail()));
    const pairs = timed.map(({ email }) => [email, unknownEmail()] as const);
    const { bodies, medians } = await reset.compareTimes(pairs);
    expect(bodies.size).toBe(1);
    expect(Math.abs(medians[0] - medians[1])).toBeLessThanOrEqual(100);
  },
);

test.fails('HU-CUE-006 · El límite tampoco revela si la cuenta existe', SLOW, async () => {
  // La misma comprobación que con una cuenta que existe, en "Hasta 5 códigos por hora".
  await reset.expectSixthLimited(unknownEmail());
  const email = unknownEmail();
  expectCodeSent(await reset.requestReset(email));
  const retryAfter = expect.any(Number) as unknown;
  expectError(await reset.requestReset(email), 429, 'resend_too_soon', { retryAfter });
});

// Lo que recibe Sentry no se puede observar en local: aquí se miran los registros y la auditoría.
test.fails('HU-CUE-006 · Ni la contraseña ni el código quedan registrados', SLOW, async () => {
  // Del personal: su cambio de contraseña sí queda en la auditoría.
  const eva = accounts.notLogged;
  const password = 'nube morada sin registrar';
  const since = new Date(Date.now() - 1000);
  const requested = await reset.requestReset(eva.email);
  expectCodeSent(requested);
  const { code } = await reset.readResetMail(eva.email);
  const confirmed = await reset.confirmReset(eva.email, { code, password });
  reset.expectPasswordChanged(confirmed);
  const ids = [requested, confirmed].map(({ headers }) => String(headers.get('x-request-id')));
  const [logs, audit] = await Promise.all([readEdgeLogs(since, ids), db.readAuditContent(ids)]);
  expect(logs.requests).toHaveLength(2);
  expect(audit).not.toHaveLength(0);
  for (const text of [logs.raw, JSON.stringify(audit)]) {
    expect(text).not.toContain(password);
    expect(reset.hasCode(text, code)).toBe(false);
  }
});

test.fails(
  'HU-CUE-006 · Doble envío de la contraseña nueva (RNF-VAL-001, regla 6)',
  SLOW,
  async () => {
    const ana = accounts.sameKey;
    const { code } = await reset.askCode(ana.email);
    const key = randomUUID();
    const first = await reset.confirmReset(ana.email, { code }, key);
    reset.expectPasswordChanged(first);
    const second = await reset.confirmReset(ana.email, { code }, key);
    expect(second).toMatchObject({ status: first.status, text: first.text });
    const reused = await reset.confirmReset(ana.email, { code, password: OLD_PASSWORD }, key);
    expectError(reused, 409, 'idempotency_key_reused');
    await reset.expectEntersWith(ana, NEW_PASSWORD);
  },
);

test.fails('HU-CUE-006 · Sin código no hay cambio', SLOW, async () => {
  const ana = accounts.withoutCode;
  await reset.askCode(ana.email);
  expectError(await reset.confirmReset(ana.email, {}), 400, 'validation_failed', { fields: ['code'] });
  await reset.expectEntersWith(ana, OLD_PASSWORD);
});

test.fails('HU-CUE-006 · Errores sin detalles internos (RNF-VAL-001, regla 4)', SLOW, async () => {
  const ana = accounts.failure;
  const mail = await reset.askCode(ana.email);
  await db.whileAccountChangeFails(ana.accountId, async (exceptionText) => {
    const reply = await reset.confirmReset(ana.email, { code: mail.code });
    // La respuesta trae solo el código estable y el número de solicitud.
    expectError(reply, 500, 'internal_error');
    expect(reply.text).not.toContain(exceptionText);
  });
  await reset.expectEntersWith(ana, OLD_PASSWORD);
  // Sin la falla, el cambio funciona: el error era de Supabase Auth.
  await reset.recover(ana.email, NEW_PASSWORD, mail);
});
