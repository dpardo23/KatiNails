import { expect, fakeJwt, hold, test } from './support/register.ts';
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

test('HU-CUE-002 · Pedir otro código después de un corte estrena llave', async ({ page }) => {
  const sent = watch(page, '/email-verification-codes');
  await page.route(RESEND, (route) => route.abort('connectionreset'));
  await openDialog(page);
  await resendButton(page).click();
  await expect(codeError(page)).toContainText('No pudimos conectarnos');
  await mockResent(page);
  await resendButton(page).click();
  await expect(resendButton(page)).toHaveText(/en \d+ s$/);
  expect(sent).toHaveLength(2);
  // Repetirla daría por enviado un correo que no sale.
  expect(sent[1]?.headers['idempotency-key']).not.toBe(sent[0]?.headers['idempotency-key']);
  // La sesión de la prueba es la que viaja.
  expect(sent[0]?.headers['authorization']?.split('.')[0]).toBe(
    `Bearer ${fakeJwt().split('.')[0] ?? ''}`,
  );
});

test('HU-CUE-002 · El reenvío muestra que está en curso sin cambiar de tamaño', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockResent(page);
  const release = await hold(page, RESEND);
  await openDialog(page);
  const spinner = resendButton(page).locator('svg');
  await expect(spinner).toHaveCount(0);
  const before = await resendButton(page).boundingBox();
  await resendButton(page).click();
  await expect(spinner).toBeVisible();
  await expect(resendButton(page)).toBeDisabled();
  expect(await resendButton(page).boundingBox()).toEqual(before);
  release();
  await expect(resendButton(page)).toHaveText(/en \d+ s$/);
  await expect(spinner).toHaveCount(0);
});

test('HU-CUE-002 · Un error igual al anterior se anuncia otra vez', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await mockVerifyError(page, 500, 'internal_error');
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(codeError(page)).toHaveText(/^No pudimos verificar tu correo/);
  // El lector de pantalla solo habla cuando entra texto nuevo en la región viva.
  await codeError(page).evaluate((region) => {
    new MutationObserver((changes) => {
      const added = changes.flatMap((change) => [...change.addedNodes]);
      if (added.some((node) => node.textContent)) region.setAttribute('data-announced', '');
    }).observe(region, { childList: true, subtree: true });
  });
  // Con el reloj quieto, el error anterior no llega a cerrarse.
  await page.clock.pauseAt(Date.now() + 60_000);
  const answered = page.waitForResponse(VERIFY);
  await verifyButton(page).click();
  await answered;
  await expect(verifyButton(page)).toBeEnabled();
  await expect(codeError(page)).toHaveAttribute('data-announced');
  await expect(codeError(page)).toHaveText(/^No pudimos verificar tu correo/);
});

test('HU-CUE-002 · Con Enter en "Verificar", el foco vuelve al campo si falla', async ({
  page,
}) => {
  await mockVerifyError(page, 500, 'internal_error');
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(codeError(page)).not.toBeEmpty();
  const release = await hold(page, VERIFY);
  await verifyButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(verifyButton(page)).toBeDisabled();
  // Un par de cuadros: el navegador suelta el foco de un botón desactivado al dibujar.
  await page.waitForTimeout(100);
  release();
  await expect(verifyButton(page)).toBeEnabled();
  const focused = page.locator(':focus');
  await expect(focused).toHaveCount(1);
  await expect(focused).toHaveAttribute('id', 'code');
});
