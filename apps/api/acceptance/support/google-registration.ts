import { randomInt, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { readAccount, setPhone } from './database.ts';
import { enterWithGoogle, expectGoogleEntered, googleToken, newGoogle } from './google.ts';
import { expectError, newForm, postCommand, uniqueIp } from './registration.ts';
import { inGroups } from './verification.ts';

type Reply = Awaited<ReturnType<typeof postCommand>>;
type Newcomer = Awaited<ReturnType<typeof newcomer>>;

/** Celular de Bolivia al azar: la base local guarda los de corridas anteriores y no admite repetidos. */
const newPhone = () =>
  `+591${String(randomInt(6, 8))}${String(randomInt(10_000_000)).padStart(7, '0')}`;

/** Le pone un celular a esa cuenta y lo devuelve. */
export async function givePhone({ accountId }: { accountId: string }): Promise<string> {
  const phone = newPhone();
  await setPhone(accountId, phone);
  return phone;
}

/** El paso de primera vez, completo y con un celular propio. */
export const newStep = () => ({
  firstNames: 'Ana',
  lastNames: 'Pérez',
  phone: newPhone(),
  ageDeclaration: 'adult',
  acceptLegal: true,
  locale: 'es',
});

/** Una persona que entró con Google por primera vez. `claims`: otros datos de su token. */
export async function newcomer(email = newForm().email, claims: object = {}) {
  const google = newGoogle(email);
  const reply = await enterWithGoogle(google, googleToken(google, claims));
  const session = expectGoogleEntered(reply, {
    accountId: expect.any(String) as string,
    email: email.toLowerCase(),
    needsOnboarding: true,
    accountClaimed: false,
  });
  const { accountId } = reply.body as { accountId: string };
  return { accountId, email: email.toLowerCase(), session };
}

/** Una persona nueva por cada nombre. */
export async function newcomers<Name extends string>(names: readonly Name[]) {
  const people = await inGroups(names.length, () => newcomer());
  return Object.fromEntries(names.map((name, i) => [name, people[i]])) as Record<Name, Newcomer>;
}

/** Envía el paso de primera vez con la sesión de esa cuenta. */
export function sendStep(
  { session }: Pick<Newcomer, 'session'>,
  body: object,
  key: string = randomUUID(),
): Promise<Reply> {
  const ip = uniqueIp();
  return postCommand('/google-registrations', body, {
    'Idempotency-Key': key,
    'X-Forwarded-For': ip,
    'CF-Connecting-IP': ip,
    Authorization: `Bearer ${session.access_token}`,
  });
}

/** El paso se completó, y la respuesta no trae ninguna clave de más. */
export function expectCompleted(reply: Reply, profileComplete = true): void {
  expect(reply.status, reply.text).toBe(201);
  expect(reply.body).toStrictEqual({ profileComplete });
}

/** Envía el paso, exige que se complete y lee la cuenta. */
export async function completeStep(ana: Newcomer, body: object = newStep()) {
  expectCompleted(await sendStep(ana, body));
  return readAccount(ana.accountId);
}

/** La cuenta sigue sin perfil, sin aceptaciones y sin consentimientos. */
export async function expectNoProfile({ accountId }: Pick<Newcomer, 'accountId'>): Promise<void> {
  const nothing = { profile: null, acceptances: [], consents: 0 };
  expect(await readAccount(accountId)).toEqual({ roles: ['client'], ...nothing });
}

/** Envía el paso y exige un error de validación solo en ese campo, sin crear el perfil. */
export async function expectStepRejected(
  ana: Newcomer,
  body: object,
  field: string,
): Promise<void> {
  expectError(await sendStep(ana, body), 400, 'validation_failed', { fields: [field] });
  await expectNoProfile(ana);
}

/** Las aceptaciones de una cuenta, sin `recent`, que cambia con la hora. */
export async function readAcceptances(accountId: string) {
  const { acceptances } = await readAccount(accountId);
  return acceptances.map((acceptance) => ({ ...acceptance, recent: null }));
}
