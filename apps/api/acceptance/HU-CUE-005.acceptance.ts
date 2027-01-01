import { expect, test } from 'vitest';
import { authUser, signIn } from './support/auth.ts';
import * as db from './support/database.ts';
import { whileContactDeletionFails } from './support/google-database.ts';
import {
  enterWithGoogle,
  expectGoogleEntered,
  expectRestarted,
  googleToken,
  newGoogle,
} from './support/google.ts';
import { refreshSession } from './support/password-reset.ts';
import { expectError, expectNoAccount, expectOneAccount, newForm } from './support/registration.ts';
import { readClaims } from './support/sessions.ts';
import {
  enter,
  expectEntered,
  expectInvalidCredentials,
  expectNoSignIn,
} from './support/sign-in.ts';
import {
  expectUnverified,
  expectVerified,
  newAccounts,
  sentCode,
  verify,
} from './support/verification.ts';

// Varias solicitudes seguidas y cambios en la base.
const SLOW = { timeout: 90_000 };

// Las cuentas se preparan fuera de las pruebas: si algo de esto falla, falla el archivo entero, y
// `test.fails` no lo esconde. Cada prueba usa la suya. El registro ya deja una sesión abierta.
const accounts = await newAccounts([
  'verified',
  'normalized',
  'claimed',
  'unverifiedByGoogle',
  'otherNonce',
  'otherApp',
  'audited',
  'failure',
]);
type Account = typeof accounts.verified;

for (const ana of [accounts.verified, accounts.normalized]) {
  const { code } = await sentCode(ana);
  await expectVerified(await verify(ana, { code }), ana);
}
const { password } = newForm();
const otherPhone = await signIn({ email: accounts.claimed.email, password });

/** El mismo correo de Gmail, sin los puntos antes de la arroba. */
const withoutDots = (email: string) => email.replace(/\.(?=.*@)/g, '');

/** Lo que responde una cuenta que ya existía: con su propio correo, no con el de Google. */
const existing = ({ accountId, email }: Account, accountClaimed: boolean) => ({
  accountId,
  email,
  needsOnboarding: false,
  accountClaimed,
});

/** Lo que responde un correo sin cuenta. El id es nuevo: se comprueba contra Supabase Auth. */
const created = (email: string) => ({
  accountId: expect.any(String) as string,
  email,
  needsOnboarding: true,
  accountClaimed: false,
});

/** Corre `action` y comprueba que esa cuenta, sin verificar, queda como estaba. */
async function expectUntouched(ana: Account, action: () => Promise<void>): Promise<void> {
  await expectNoSignIn(ana, action);
  await expectOneAccount(ana);
  await expectUnverified(ana);
  expect(await db.readGoogleIdentities(ana.accountId)).toEqual([]);
  const { access_token, refresh_token } = ana.session;
  expect(await authUser(access_token)).toEqual({ status: 200, id: ana.accountId });
  expect((await refreshSession(refresh_token)).status).toBe(200);
  expectEntered(await enter(ana.email), ana);
}

test(
  'HU-CUE-005 · Cuenta existente con el correo verificado (RF-CUE-003, regla 3)',
  SLOW,
  async () => {
    const ana = accounts.verified;
    const google = newGoogle(ana.email);
    const session = expectGoogleEntered(await enterWithGoogle(google), existing(ana, false));
    // La tabla de citas todavía no existe: cuelgan de la cuenta, y es la misma.
    expect(await authUser(session.access_token)).toEqual({ status: 200, id: ana.accountId });
    expect(await db.readGoogleIdentities(ana.accountId)).toEqual([google.sub]);
    expectEntered(await enter(ana.email), ana, true);
  },
);

test('HU-CUE-005 · Unión por correo normalizado', SLOW, async () => {
  const ana = accounts.normalized;
  const google = newGoogle(withoutDots(ana.email));
  // La segunda vez, su cuenta de Google ya está vinculada.
  for (let visit = 1; visit <= 2; visit += 1) {
    expectGoogleEntered(await enterWithGoogle(google), existing(ana, false));
    expect(await db.readGoogleIdentities(ana.accountId)).toEqual([google.sub]);
    const counts = await Promise.all([ana, google].map(db.countAccounts));
    expect(counts.reduce((total, { users }) => total + users, 0)).toBe(1);
    expect(counts.reduce((total, { emails }) => total + emails, 0)).toBe(1);
    expectEntered(await enter(ana.email), ana, true);
  }
});

test.fails(
  'HU-CUE-005 · Cuenta creada con un correo ajeno (RF-CUE-003, regla 3)',
  SLOW,
  async () => {
    const ana = accounts.claimed;
    const google = newGoogle(ana.email);
    // La cuenta sin verificar se reinicia: quien entra con Google recibe una nueva.
    const { accountId, session } = expectRestarted(await enterWithGoogle(google), ana);
    expect((await db.readAuthUser(accountId)).confirmed).toBe(true);
    expect(await db.readGoogleIdentities(accountId)).toEqual([google.sub]);
    expectInvalidCredentials(await enter(ana.email));
    // Las dos sesiones anteriores están cerradas y solo queda la nueva.
    for (const token of [ana.session.access_token, otherPhone]) {
      expect(await authUser(token)).toEqual({ status: 403 });
    }
    expect((await refreshSession(ana.session.refresh_token)).status).toBe(400);
    expect((await db.readSignIns(accountId)).sessions).toBe(1);
    expect(await authUser(session.access_token)).toEqual({ status: 200, id: accountId });
    expect((await refreshSession(session.refresh_token)).status).toBe(200);
  },
);

test('HU-CUE-005 · Correo no verificado por Google', SLOW, async () => {
  const tryToEnter = async (email: string) => {
    const google = newGoogle(email);
    const reply = await enterWithGoogle(google, googleToken(google, { email_verified: false }));
    expectError(reply, 422, 'google_email_unverified');
  };
  const { email } = newForm();
  await tryToEnter(email);
  await expectNoAccount({ email });
  const ana = accounts.unverifiedByGoogle;
  await expectUntouched(ana, () => tryToEnter(ana.email));
});

test('HU-CUE-005 · Correo sin cuenta', SLOW, async () => {
  const { email } = newForm();
  const reply = await enterWithGoogle(newGoogle(email));
  const { access_token } = expectGoogleEntered(reply, created(email));
  const { accountId } = reply.body as Account;
  expect(await authUser(access_token)).toEqual({ status: 200, id: accountId });
  expect(readClaims(access_token)).toMatchObject({ sub: accountId, user_role: 'client' });
  // El perfil y las aceptaciones llegan con el paso de primera vez (HU-CUE-020).
  const nothingElse = { profile: null, acceptances: [], consents: 0 };
  expect(await db.readAccount(accountId)).toEqual({ roles: ['client'], ...nothingElse });
  expect(await db.countAccounts({ email })).toEqual({ users: 1, emails: 0 });
  expect((await db.readAuthUser(accountId)).confirmed).toBe(true);
});

test(
  'HU-CUE-005 · Datos que se toman de Google (RF-CUE-003, regla 5)',
  SLOW,
  async () => {
    const google = newGoogle(newForm().email);
    const others = { locale: 'es-BO', birthdate: '1987-06-05', phone_number: '+59171234567' };
    const reply = await enterWithGoogle(google, googleToken(google, others));
    expectGoogleEntered(reply, created(google.email));
    const { metadata, row } = await db.readAuthUser((reply.body as Account).accountId);
    const { name, email, picture } = google;
    // Los tres datos, y lo que Supabase Auth anota con ellos para reconocer la cuenta de Google.
    const allowed = [
      ...['name', 'full_name', 'email', 'picture', 'avatar_url'],
      ...['iss', 'sub', 'provider_id', 'email_verified', 'phone_verified'],
    ];
    expect(metadata).toContainEqual(expect.objectContaining({ name, email, picture }));
    expect(metadata.flatMap(Object.keys).filter((key) => !allowed.includes(key))).toEqual([]);
    const values = ['es-BO', '1987-06-05', '59171234567'];
    expect(values.filter((value) => row.includes(value))).toEqual([]);
  },
);

test('HU-CUE-005 · Token con otro nonce', SLOW, async () => {
  const ana = accounts.otherNonce;
  const google = newGoogle(ana.email);
  await expectUntouched(ana, async () => {
    const { nonce } = googleToken(google);
    const reply = await enterWithGoogle(google, { ...googleToken(google), nonce });
    expectError(reply, 401, 'invalid_credentials');
  });
});

test('HU-CUE-005 · Token de otra app', SLOW, async () => {
  const ana = accounts.otherApp;
  const google = newGoogle(ana.email);
  await expectUntouched(ana, async () => {
    const aud = 'otra-app';
    const reply = await enterWithGoogle(google, googleToken(google, { aud }));
    expectError(reply, 401, 'invalid_credentials');
  });
});

// Calidad y seguridad
test.fails('HU-CUE-005 · Toma de cuenta auditada', SLOW, async () => {
  const ana = accounts.audited;
  const reply = await enterWithGoogle(newGoogle(ana.email));
  expectRestarted(reply, ana);
  // Con el id de la cuenta anterior.
  const audit = await db.readAudit(ana.accountId, ana.email, 'account_claimed_by_google');
  expect(audit).toEqual({ requests: [reply.headers.get('x-request-id')], leaks: 0 });
});

test.fails(
  'HU-CUE-005 · Errores sin detalles internos (RNF-VAL-001, regla 4)',
  SLOW,
  async () => {
    const ana = accounts.failure;
    const google = newGoogle(ana.email);
    const newcomer = newGoogle(newForm().email);
    const expectFailure = async (person: typeof google, exceptionText: string) => {
      const reply = await enterWithGoogle(person);
      expectError(reply, 500, 'internal_error');
      expect(reply.text).not.toContain(exceptionText);
    };
    // El reinicio de una cuenta que no se puede borrar: queda como estaba.
    await whileContactDeletionFails(ana.email, (text) => expectFailure(google, text));
    expect(await db.readGoogleIdentities(ana.accountId)).toEqual([]);
    expectEntered(await enter(ana.email), ana);
    // Una cuenta nueva cuyo rol no se puede guardar.
    await db.whileRoleFails(newcomer.email, (text) => expectFailure(newcomer, text));
    await expectNoAccount(newcomer);
    // Sin la falla, las dos entran: no quedó nada a medias.
    expectRestarted(await enterWithGoogle(google), ana);
    expectGoogleEntered(await enterWithGoogle(newcomer), created(newcomer.email));
  },
);
