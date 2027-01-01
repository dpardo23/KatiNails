// cspell:ignore anaperez
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { authUser } from './support/auth.ts';
import * as db from './support/database.ts';
import { readEdgeLogs } from './support/edge-logs.ts';
import { addConsent } from './support/google-database.ts';
import {
  completeStep,
  expectCompleted,
  expectNoProfile,
  expectStepRejected,
  givePhone,
  newcomer,
  newcomers,
  newStep,
  readAcceptances,
  sendStep,
} from './support/google-registration.ts';
import {
  enterWithGoogle,
  expectGoogleEntered,
  expectRestarted,
  newGoogle,
} from './support/google.ts';
import { p95 } from './support/legal.ts';
import { refreshSession } from './support/password-reset.ts';
import {
  expectError,
  expectNoAccount,
  expectRateLimited,
  newForm,
  register,
  submit,
  uniqueSuffix,
} from './support/registration.ts';
import { enter, expectEntered, expectInvalidCredentials } from './support/sign-in.ts';
import {
  expectInvalidBody,
  expectVerified,
  inGroups,
  newAccounts,
  sentCode,
  verify,
} from './support/verification.ts';

// Varias solicitudes seguidas y cambios en la base.
const SLOW = { timeout: 90_000 };

// Las cuentas y los ingresos con Google se preparan fuera de las pruebas: si algo de esto falla, falla
// el archivo entero, y `test.fails` no lo esconde. Cada prueba usa los suyos.
const people = await newcomers([
  'complete', 'noAge', 'adult', 'minor', 'noLegal', 'acceptance', 'noConsents', 'phoneTaken',
  'phoneLater', 'badPhone', 'otherLocale', 'twice', 'extraField', 'failure', 'sameKey', 'limit',
]);
const timingPeople = await inGroups(50, () => newcomer());
const noLastNames = { name: 'Ana', given_name: 'Ana', family_name: undefined };
const withoutLastNames = await newcomer(newForm().email, noLastNames);

// Cuentas registradas con correo. Las que después se reinician no lo verificaron.
const accounts = await newAccounts([
  'phoneOwner', 'limitPhoneOwner', 'withProfile', 'restarted', 'declared', 'reminded', 'verified',
  'audited', 'interrupted',
]);
const takenPhone = await givePhone(accounts.phoneOwner);
const limitTakenPhone = await givePhone(accounts.limitPhoneOwner);
await addConsent(accounts.restarted.accountId);
const { code } = await sentCode(accounts.verified);
await expectVerified(await verify(accounts.verified, { code }), accounts.verified);

// Para Gmail es el mismo correo, con puntos o sin ellos. La otra persona se registra después.
const variant = uniqueSuffix();
const lateOwner = await newcomer(`anaperez.${variant}@gmail.com`);
await register({ ...newForm(), email: `ana.perez.${variant}@gmail.com` });
const upperCase = uniqueSuffix();
const withUpperCase = await newcomer(`Ana.Perez.${upperCase.toUpperCase()}@Gmail.com`);

/** Lo que responde entrar con Google a una cuenta que ya tiene su perfil. */
const withProfile = ({ accountId, email }: { accountId: string; email: string }) => {
  return { accountId, email, needsOnboarding: false, accountClaimed: false };
};

test.fails('HU-CUE-020 · Paso completo', SLOW, async () => {
  const ana = people.complete;
  const step = newStep();
  const { roles, profile } = await completeStep(ana, step);
  expect(roles).toEqual(['client']);
  expect(profile).toEqual({
    status: 'active',
    first_names: 'Ana',
    last_names: 'Pérez',
    locale: 'es',
    phone: step.phone,
    email: ana.email,
    email_verified_at: expect.any(String) as unknown,
  });
});

test.fails('HU-CUE-020 · Sin declarar la edad (RF-CUE-001, regla 3)', SLOW, async () => {
  const step = { ...newStep(), ageDeclaration: undefined };
  await expectStepRejected(people.noAge, step, 'ageDeclaration');
});

for (const [example, ageDeclaration, ana] of [
  ['Soy mayor de 18 años', 'adult', people.adult],
  ['Tengo entre 14 y 18 años y mi representante legal me autoriza', 'minor_14_18', people.minor],
] as const) {
  test.fails(`HU-CUE-020 · Edad declarada · ${example}`, SLOW, async () => {
    const { acceptances } = await completeStep(ana, { ...newStep(), ageDeclaration });
    const ages = acceptances.map((row) => row.age_declaration);
    expect(ages).toEqual([ageDeclaration, ageDeclaration]);
  });
}

test.fails('HU-CUE-020 · Sin aceptar los documentos (RF-CUE-005, regla 1)', SLOW, async () => {
  for (const acceptLegal of [undefined, false]) {
    await expectStepRejected(people.noLegal, { ...newStep(), acceptLegal }, 'acceptLegal');
  }
});

test.fails('HU-CUE-020 · Registro de la aceptación (RF-CUE-005, regla 3)', SLOW, async () => {
  const { acceptances } = await completeStep(people.acceptance);
  const common = {
    version: '3.0.0',
    locale: 'es',
    // Solo estos tres datos: nunca el `User-Agent` completo.
    device: { type: 'mobile', os: 'Android', browser: 'Firefox' },
    age_declaration: 'adult',
    accepted_at: expect.any(String) as unknown,
    recent: true,
  };
  expect(acceptances).toStrictEqual([
    { document: 'privacy', ...common },
    { document: 'terms', ...common },
  ]);
});

test.fails(
  'HU-CUE-020 · Sin consentimientos en este paso (RF-CUE-005, regla 2)',
  SLOW,
  async () => {
    expect((await completeStep(people.noConsents)).consents).toBe(0);
  },
);

test.fails('HU-CUE-020 · Celular de otra clienta (RF-CUE-001, regla 4)', SLOW, async () => {
  const ana = people.phoneTaken;
  // `expectError` no admite ninguna clave de más: no sale ningún dato de la otra clienta.
  expectError(await sendStep(ana, { ...newStep(), phone: takenPhone }), 409, 'phone_taken');
  await expectNoProfile(ana);
});

test.fails('HU-CUE-020 · Celular para después (RF-CUE-006, reglas 1 y 3)', SLOW, async () => {
  const ana = people.phoneLater;
  expectCompleted(await sendStep(ana, { ...newStep(), phone: undefined }), false);
  const { profile } = await db.readAccount(ana.accountId);
  expect(profile).toMatchObject({ status: 'active', phone: null, email: ana.email });
});

test.fails('HU-CUE-020 · Sin apellidos (RF-CUE-001, regla 1)', SLOW, async () => {
  for (const lastNames of [undefined, '', '  ']) {
    await expectStepRejected(withoutLastNames, { ...newStep(), lastNames }, 'lastNames');
  }
});

test.fails('HU-CUE-020 · Celular con formato inválido', SLOW, async () => {
  await expectStepRejected(people.badPhone, { ...newStep(), phone: '+5917123' }, 'phone');
});

test.fails('HU-CUE-020 · Idioma de la cuenta (RF-GEN-005, regla 2)', SLOW, async () => {
  const step = { ...newStep(), locale: 'pt' };
  const { profile, acceptances } = await completeStep(people.otherLocale, step);
  expect(profile).toMatchObject({ locale: 'pt' });
  expect(acceptances.map(({ locale }) => locale)).toEqual(['pt', 'pt']);
});

test.fails('HU-CUE-020 · Perfil ya creado', SLOW, async () => {
  const ana = people.twice;
  const step = newStep();
  const { profile } = await completeStep(ana, step);
  // El celular también se repite, pero es el suyo.
  expectError(await sendStep(ana, step), 409, 'profile_already_exists');
  const after = await db.readAccount(ana.accountId);
  expect(after.profile).toEqual(profile);
  expect(after.acceptances).toHaveLength(2);
});

test.fails('HU-CUE-020 · Solo cuentas de Google sin perfil', SLOW, async () => {
  const lucia = accounts.withProfile;
  const { profile } = await db.readAccount(lucia.accountId);
  expectError(await sendStep(lucia, newStep()), 409, 'profile_already_exists');
  expect((await db.readAccount(lucia.accountId)).profile).toEqual(profile);
});

test.fails('HU-CUE-020 · Correo que otra cuenta ya usa', SLOW, async () => {
  expectError(await sendStep(lateOwner, newStep()), 409, 'email_taken');
  await expectNoProfile(lateOwner);
});

test.fails('HU-CUE-020 · Reinicio de una cuenta sin verificar (ADR-0081)', SLOW, async () => {
  const previous = accounts.restarted;
  const ana = expectRestarted(await enterWithGoogle(newGoogle(previous.email)), previous);
  await expectNoProfile(ana);
  expect(await authUser(ana.session.access_token)).toEqual({ status: 200, id: ana.accountId });
  // Una sola usuaria con ese correo, la nueva, y ningún contacto.
  expect(await db.countAccounts(previous)).toEqual({ users: 1, emails: 0 });
  const rest = await db.readAccount(previous.accountId);
  expect(rest).toMatchObject({ roles: [], profile: null, consents: 0 });
  expectInvalidCredentials(await enter(previous.email));
  expect(await authUser(previous.session.access_token)).toEqual({ status: 403 });
  expect((await refreshSession(previous.session.refresh_token)).status).toBe(400);
});

test.fails('HU-CUE-020 · Sus declaraciones son propias (ADR-0081)', SLOW, async () => {
  const previous = accounts.declared;
  const before = await readAcceptances(previous.accountId);
  expect(before.map((row) => row.age_declaration)).toEqual(['adult', 'adult']);
  const ana = expectRestarted(await enterWithGoogle(newGoogle(previous.email)), previous);
  await completeStep(ana, { ...newStep(), ageDeclaration: 'minor_14_18' });
  const own = await readAcceptances(ana.accountId);
  expect(own.map((row) => row.age_declaration)).toEqual(['minor_14_18', 'minor_14_18']);
  expect(await readAcceptances(previous.accountId)).toEqual(before);
});

test.fails('HU-CUE-020 · El aviso sigue hasta terminar el paso', SLOW, async () => {
  const previous = accounts.reminded;
  const google = newGoogle(previous.email);
  const ana = expectRestarted(await enterWithGoogle(google), previous);
  // Los demás ingresos son a la misma cuenta nueva.
  for (let visit = 2; visit <= 3; visit += 1) {
    const again = expectRestarted(await enterWithGoogle(google), previous);
    expect(again.accountId).toBe(ana.accountId);
    if (visit === 3) await completeStep(again);
  }
  expectGoogleEntered(await enterWithGoogle(google), withProfile(ana));
});

// Ya pasa: entrar con Google a una cuenta verificada la vincula y no le quita nada.
test('HU-CUE-020 · Una cuenta verificada nunca se reinicia', SLOW, async () => {
  const ana = accounts.verified;
  const { accountId, email } = ana;
  const { profile } = await db.readAccount(accountId);
  const acceptances = await readAcceptances(accountId);
  expectGoogleEntered(await enterWithGoogle(newGoogle(email)), withProfile(ana));
  expect((await db.readAccount(accountId)).profile).toEqual(profile);
  expect(await readAcceptances(accountId)).toEqual(acceptances);
  expectEntered(await enter(email), ana, true);
});

// Calidad y seguridad
test.fails(
  'HU-CUE-020 · Campos que nunca vienen del teléfono (RNF-VAL-001, regla 3)',
  SLOW,
  async () => {
    const ana = people.extraField;
    const step = newStep();
    for (const extra of [{ role: 'admin' }, { email: newForm().email }]) {
      expectInvalidBody(await sendStep(ana, { ...step, ...extra }));
      await expectNoProfile(ana);
    }
    // Sin el campo, el mismo envío sí se acepta.
    expect((await completeStep(ana, step)).roles).toEqual(['client']);
  },
);

test.fails('HU-CUE-020 · El correo sale del token', SLOW, async () => {
  const { profile } = await completeStep(withUpperCase);
  expect(profile).toMatchObject({ email: `ana.perez.${upperCase}@gmail.com` });
  // Para Gmail, sin los puntos es el mismo correo.
  const sameEmail = { ...newForm(), email: `anaperez${upperCase}@gmail.com` };
  expectError(await submit(sameEmail), 409, 'email_taken');
});

test.fails('HU-CUE-020 · Reinicio auditado', SLOW, async () => {
  const previous = accounts.audited;
  const reply = await enterWithGoogle(newGoogle(previous.email));
  expectRestarted(reply, previous);
  const action = 'account_claimed_by_google';
  const audit = await db.readAudit(previous.accountId, previous.email, action);
  expect(audit).toEqual({ requests: [reply.headers.get('x-request-id')], leaks: 0 });
});

test.fails('HU-CUE-020 · Reinicio interrumpido', SLOW, async () => {
  const previous = accounts.interrupted;
  const google = newGoogle(previous.email);
  await db.whileRoleFails(previous.email, async (exceptionText) => {
    const reply = await enterWithGoogle(google);
    expectError(reply, 500, 'internal_error');
    expect(reply.text).not.toContain(exceptionText);
  });
  // La cuenta anterior ya no existe, y la nueva todavía no.
  await expectNoAccount(previous);
  await expectNoProfile(expectRestarted(await enterWithGoogle(google), previous));
});

test.fails('HU-CUE-020 · Todo o nada', SLOW, async () => {
  const ana = people.failure;
  const step = newStep();
  await db.whileAcceptanceFails(ana.accountId, async (exceptionText) => {
    const reply = await sendStep(ana, step);
    // `expectError` exige el "request_id".
    expectError(reply, 500, 'internal_error');
    expect(reply.text).not.toContain(exceptionText);
    await expectNoProfile(ana);
  });
  // Sin la falla, el mismo paso se completa.
  expect((await completeStep(ana, step)).acceptances).toHaveLength(2);
});

test.fails(
  'HU-CUE-020 · Doble envío con la misma llave (RNF-VAL-001, regla 6)',
  SLOW,
  async () => {
    const ana = people.sameKey;
    const step = newStep();
    const key = randomUUID();
    const first = await sendStep(ana, step, key);
    expectCompleted(first);
    // Si se ejecutara de nuevo, daría "profile_already_exists".
    const retry = await sendStep(ana, step, key);
    expect(retry.status).toBe(first.status);
    expect(retry.text).toBe(first.text);
    expect((await db.readAccount(ana.accountId)).acceptances).toHaveLength(2);
  },
);

test.fails('HU-CUE-020 · Límite general (RNF-ABU-001, regla 1)', SLOW, async () => {
  const ana = people.limit;
  // Los rechazos también cuentan.
  await inGroups(60, async () => {
    const step = { ...newStep(), phone: limitTakenPhone };
    expectError(await sendStep(ana, step), 409, 'phone_taken');
  });
  expectRateLimited(await sendStep(ana, newStep()));
  await expectNoProfile(ana);
});

test.fails('HU-CUE-020 · Tiempo de respuesta (RNF-BD-001, regla 3)', SLOW, async () => {
  const since = new Date(Date.now() - 1000);
  const requestIds: string[] = [];
  for (const ana of timingPeople) {
    const reply = await sendStep(ana, newStep());
    expectCompleted(reply);
    requestIds.push(String(reply.headers.get('x-request-id')));
  }
  const { requests } = await readEdgeLogs(since, requestIds);
  expect(requests).toHaveLength(50);
  const commandP95 = p95(requests.map((log) => log.duration_ms));
  expect(commandP95).toBeGreaterThan(0);
  expect(commandP95).toBeLessThan(300);
});
