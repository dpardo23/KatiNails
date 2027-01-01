// cspell:ignore anaperez
import { expect } from 'vitest';
import { readAccount, readAudit } from './database.ts';
import { completeStep, newStep, readAcceptances, sendStep } from './google-registration.ts';
import { enterWithGoogle, expectGoogleEntered, expectRestarted, newGoogle } from './google.ts';
import { expectError, expectNoAccount, newForm, register, uniqueSuffix } from './registration.ts';
import { enter, expectEntered } from './sign-in.ts';
import { expectVerified, sentCode, verify } from './verification.ts';

type Variant = Awaited<ReturnType<typeof newVariant>>;

/** Ana entró con Google y no terminó el paso. Después, otra persona registró una variante de su correo. */
export async function newVariant() {
  const suffix = uniqueSuffix();
  const google = newGoogle(`anaperez.${suffix}@gmail.com`);
  const reply = await enterWithGoogle(google);
  const { accountId } = reply.body as { accountId: string };
  const { email } = google;
  const unfinished = { accountId, email, needsOnboarding: true, accountClaimed: false };
  expectGoogleEntered(reply, unfinished);
  const other = await register({ ...newForm(), email: `ana.perez.${suffix}@gmail.com` });
  return { google, unfinished, other };
}

/** Lo mismo, y la otra persona verificó su correo. */
export async function newVerifiedVariant() {
  const variant = await newVariant();
  const { code } = await sentCode(variant.other);
  await expectVerified(await verify(variant.other, { code }), variant.other);
  return variant;
}

/** Ana vuelve a entrar: la otra cuenta se borra, queda en la auditoría, y Ana termina el paso. */
export async function expectVariantRestarted({ google, unfinished, other }: Variant) {
  const reply = await enterWithGoogle(google);
  const ana = expectRestarted(reply, { accountId: other.accountId, email: google.email });
  // Ana sigue en su misma cuenta: la que se borra es la otra.
  expect(ana.accountId).toBe(unfinished.accountId);
  await expectNoAccount(other);
  const audit = await readAudit(other.accountId, other.email, 'account_claimed_by_google');
  expect(audit).toEqual({ requests: [reply.headers.get('x-request-id')], leaks: 0 });
  // El token de la cuenta borrada todavía no venció, pero ya no sirve.
  expectError(await sendStep(other, newStep()), 401, 'unauthorized');
  expect((await completeStep(ana)).profile).toMatchObject({ email: google.email });
}

/** Ana vuelve a entrar: la otra cuenta no cambia, y Ana no recibe ningún aviso. */
export async function expectVariantKept({ google, unfinished, other }: Variant) {
  const { profile } = await readAccount(other.accountId);
  const acceptances = await readAcceptances(other.accountId);
  expectGoogleEntered(await enterWithGoogle(google), unfinished);
  expect((await readAccount(other.accountId)).profile).toEqual(profile);
  expect(await readAcceptances(other.accountId)).toEqual(acceptances);
  expectEntered(await enter(other.email), other, true);
}
