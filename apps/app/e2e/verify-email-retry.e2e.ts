import { expect, fakeJwt, test } from './support/register.ts';
import {
  CODE,
  codeError,
  codeField,
  mockResent,
  mockVerified,
  mockVerifyError,
  openDialog,
  openSignedIn,
  RESEND,
  resendButton,
  VERIFY,
  verifyButton,
  watch,
} from './support/verify-email.ts';

test.beforeEach(async ({ page }) => {
  await mockVerified(page);
  await openSignedIn(page);
});

test('HU-CUE-002 · El mismo código repite la llave después de un corte', async ({ page }) => {
  const sent = watch(page, '/email-verifications');
  await page.route(VERIFY, (route) => route.abort('connectionreset'));
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(codeError(page)).toContainText('No pudimos conectarnos');
  await expect(codeField(page)).toHaveValue(CODE);

  await mockVerifyError(page, 422, 'code_invalid', { attemptsLeft: 4 });
  await verifyButton(page).click();
  await expect(codeField(page)).toHaveValue('');
  const [first, second] = sent.map(({ headers }) => headers['idempotency-key']);
  expect(second).toBe(first);

  // La respuesta fue definitiva: el mismo código otra vez es otro intento.
  await codeField(page).pressSequentially(CODE);
  await expect.poll(() => sent.length).toBe(3);
  expect(sent[2]?.headers['idempotency-key']).not.toBe(first);
});

test('HU-CUE-002 · Con el código vencido, pedir otro después de un corte estrena llave', async ({
  page,
}) => {
  const sent = watch(page, '/email-verification-codes');
  await page.route(RESEND, (route) => route.abort('connectionreset'));
  await mockVerifyError(page, 410, 'code_expired');
  await openDialog(page);
  await resendButton(page).click();
  await expect(codeError(page)).toContainText('No pudimos conectarnos');
  await codeField(page).pressSequentially(CODE);
  await expect(codeError(page)).toHaveText('Este código ya no sirve. Pide uno nuevo');
  await mockResent(page);
  await resendButton(page).click();
  await expect(resendButton(page)).toHaveText(/en \d+ s$/);
  expect(sent).toHaveLength(2);
  expect(sent[1]?.headers['idempotency-key']).not.toBe(sent[0]?.headers['idempotency-key']);
});

test('HU-CUE-002 · Pedir otro código después de un corte repite la llave', async ({ page }) => {
  const sent = watch(page, '/email-verification-codes');
  await page.route(RESEND, (route) => route.abort('connectionreset'));
  await openDialog(page);
  await resendButton(page).click();
  await expect(codeError(page)).toContainText('No pudimos conectarnos');
  await mockResent(page);
  await resendButton(page).click();
  await expect(resendButton(page)).toHaveText(/en \d+ s$/);
  expect(sent).toHaveLength(2);
  expect(sent[1]?.headers['idempotency-key']).toBe(sent[0]?.headers['idempotency-key']);
  // La sesión de la prueba es la que viaja.
  expect(sent[0]?.headers['authorization']?.split('.')[0]).toBe(
    `Bearer ${fakeJwt().split('.')[0] ?? ''}`,
  );
});
