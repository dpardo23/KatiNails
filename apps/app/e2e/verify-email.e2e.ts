import { expect, hold, mockApi, REQUEST_ID, test } from './support/register.ts';
import { expiredDialog } from './support/session.ts';
import {
  CODE,
  codeError,
  codeField,
  dialog,
  mockResendError,
  mockResent,
  mockVerified,
  mockVerifyError,
  notice,
  openDialog,
  openSignedIn,
  resendButton,
  success,
  VERIFY,
  verifyButton,
  watch,
} from './support/verify-email.ts';

test.beforeEach(async ({ page }) => {
  await mockVerified(page);
  await openSignedIn(page);
});

test('HU-CUE-002 · Aviso fijo', async ({ page }) => {
  for (const path of ['/', '/register']) {
    await page.goto(path);
    await expect(notice(page)).toContainText('Verifica tu correo para reservar y comprar');
    // Un solo botón: no hay cómo cerrarlo.
    await expect(notice(page).getByRole('button')).toHaveText(['Escribir el código']);
  }
  await openDialog(page);
  await dialog(page).getByRole('button', { name: 'Más tarde' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(notice(page)).toBeVisible();
});

test('HU-CUE-002 · Verificar desde el aviso', async ({ page }) => {
  const sent = watch(page, '/email-verifications');
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(success(page)).toBeFocused();
  await expect(notice(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL('/');
  // El botón que abrió el diálogo ya no existe: el foco sigue en la página.
  await expect(page.getByRole('main')).toBeFocused();

  expect(sent).toHaveLength(1);
  expect(sent[0]?.body).toEqual({ code: CODE });
  expect(sent[0]?.headers).toMatchObject({
    authorization: expect.stringMatching(/^Bearer .+\..+\..+$/),
    'x-region': 'sa-east-1',
    'idempotency-key': expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
});

test('HU-CUE-002 · Campo del código', async ({ page }) => {
  const sent = watch(page, '/email-verifications');
  const release = await hold(page, VERIFY);
  await openDialog(page);
  const field = codeField(page);
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('inputmode', 'numeric');
  await expect(field).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(dialog(page).getByRole('textbox')).toHaveCount(1);
  const boxes = page.getByTestId('code-box');
  await expect(boxes).toHaveCount(6);

  await field.pressSequentially('4a8');
  await expect(field).toHaveValue('48');
  await expect(boxes).toHaveText(['4', '8', '', '', '', '']);
  expect(sent).toHaveLength(0);

  // Lo pegado reemplaza lo escrito, aunque traiga espacios.
  await field.evaluate((input) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text', ' 482 913 ');
    input.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  });
  await expect(boxes).toHaveText(['4', '8', '2', '9', '1', '3']);
  await expect.poll(() => sent.length).toBe(1);
  // Ni Enter ni otra tecla lo envían otra vez.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Backspace');
  await expect(verifyButton(page)).toBeDisabled();
  release();
  await expect(success(page)).toBeVisible();
  expect(sent).toHaveLength(1);
});

test('HU-CUE-002 · Código incorrecto', async ({ page }) => {
  await mockVerifyError(page, 422, 'code_invalid', { attemptsLeft: 4 });
  await openDialog(page);
  await codeField(page).pressSequentially('111111');
  await expect(codeError(page)).toHaveText('El código no es correcto. Te quedan 4 intentos');
  await expect(codeField(page)).toHaveValue('');
  await expect(codeField(page)).toBeFocused();
  await expect(codeField(page)).toHaveAttribute('aria-invalid', 'true');

  await mockVerifyError(page, 422, 'code_invalid', { attemptsLeft: 1 });
  await codeField(page).pressSequentially('222222');
  await expect(codeError(page)).toHaveText('El código no es correcto. Te queda 1 intento');
});

for (const code of ['code_expired', 'code_attempts_exceeded']) {
  test(`HU-CUE-002 · Código vencido o bloqueado: ${code}`, async ({ page }) => {
    await mockVerifyError(page, 410, code);
    await mockResent(page);
    await openDialog(page);
    await codeField(page).pressSequentially(CODE);
    await expect(codeError(page)).toHaveText('Este código ya no sirve. Pide uno nuevo');
    await expect(codeField(page)).toHaveValue('');
    await expect(resendButton(page)).toBeInViewport({ ratio: 1 });
    await expect(resendButton(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(codeError(page)).toBeEmpty();
    await expect(codeField(page)).toBeFocused();
  });
}

test('HU-CUE-002 · Cuenta regresiva del reenvío', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  // Al recargar no se sabe cuándo se envió: lo dice la API.
  await mockResendError(page, 429, 'resend_too_soon', { retryAfter: 40 });
  await openDialog(page);
  const status = dialog(page).getByRole('status').last();
  await expect(resendButton(page)).toBeEnabled();
  await page.clock.pauseAt(Date.now() + 60_000);
  await resendButton(page).click();
  await expect(resendButton(page)).toHaveText('Enviar un código nuevo en 40 s');
  await expect(resendButton(page)).toBeDisabled();
  await expect(codeError(page)).toBeEmpty();
  // Al lector de pantalla no se le repite cada segundo.
  await expect(status).toHaveText('Podrás pedir un código nuevo en menos de un minuto');
  await page.clock.runFor(10_000);
  await expect(resendButton(page)).toHaveText('Enviar un código nuevo en 30 s');
  await expect(status).toHaveText('Podrás pedir un código nuevo en menos de un minuto');

  // Sigue la hora aunque el teléfono haya dormido.
  await page.clock.fastForward(29_000);
  await expect(resendButton(page)).toHaveText('Enviar un código nuevo en 1 s');
  await page.clock.runFor(1000);
  await expect(resendButton(page)).toHaveText('Enviar un código nuevo');
  await expect(resendButton(page)).toBeEnabled();
  await expect(status).toHaveText('Ya puedes pedir un código nuevo');
});

test('HU-CUE-002 · Un código nuevo reinicia la cuenta y vacía el campo', async ({ page }) => {
  const sent = watch(page, '/email-verification-codes');
  await mockResent(page);
  await openDialog(page);
  await codeField(page).pressSequentially('48');
  await resendButton(page).click();
  await expect(resendButton(page)).toHaveText(/en (60|59) s$/);
  await expect(codeField(page)).toHaveValue('');
  await expect(codeField(page)).toBeFocused();
  expect(sent.map(({ body }) => body)).toEqual([{}]);
  // La cuenta sigue al cerrar y volver a abrir.
  await page.keyboard.press('Escape');
  await openDialog(page);
  await expect(resendButton(page)).toBeDisabled();
});

test('HU-CUE-002 · Límite por hora', async ({ page }) => {
  await mockResendError(page, 429, 'rate_limited', { retryAfter: 900 });
  await openDialog(page);
  await resendButton(page).click();
  await expect(codeError(page)).toHaveText('Intenta de nuevo en 15 min');
});

test('HU-CUE-002 · Límite por día, con la espera en horas', async ({ page }) => {
  await mockResendError(page, 429, 'rate_limited', { retryAfter: 82_800 });
  await openDialog(page);
  await resendButton(page).click();
  await expect(codeError(page)).toHaveText('Intenta de nuevo en 23 h');
});

test('HU-CUE-002 · Correo de destino', async ({ page }) => {
  await openDialog(page);
  await expect(dialog(page)).toContainText('Te enviamos un código de 6 dígitos a ana@correo.com');
  await expect(codeField(page)).toHaveAccessibleDescription(/ana@correo\.com/);
});

test('HU-CUE-002 · Sin conexión', async ({ page, context }) => {
  const sent = watch(page, '/email-verifications');
  await openDialog(page);
  await codeField(page).pressSequentially('48291');
  await context.setOffline(true);
  const offline = dialog(page).getByText('Sin conexión', { exact: true });
  await expect(offline).toBeInViewport();
  // Se ve de verdad: nada queda encima.
  const isOnTop = await offline.evaluate((line) => {
    const { left, top, width, height } = line.getBoundingClientRect();
    return line.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  });
  expect(isOnTop).toBe(true);
  await expect(verifyButton(page)).toBeDisabled();
  await expect(resendButton(page)).toBeDisabled();
  await codeField(page).pressSequentially('3');
  await expect(codeField(page)).toHaveValue(CODE);
  expect(sent).toHaveLength(0);

  await context.setOffline(false);
  await expect(offline).toBeHidden();
  await expect(codeField(page)).toHaveValue(CODE);
  await verifyButton(page).click();
  await expect(success(page)).toBeVisible();
});

test('HU-CUE-002 · Error inesperado', async ({ page }) => {
  await mockVerifyError(page, 500, 'internal_error');
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(codeError(page)).toHaveText(
    `No pudimos verificar tu correo. Intenta de nuevo. Código: ${REQUEST_ID}`,
  );
  await expect(codeField(page)).toHaveValue(CODE);
  await mockResendError(page, 500, 'internal_error');
  await resendButton(page).click();
  await expect(codeError(page)).toHaveText(
    `No pudimos enviar un código nuevo. Intenta de nuevo. Código: ${REQUEST_ID}`,
  );
});

test('HU-CUE-002 · Una respuesta que no es de la API', async ({ page }) => {
  await mockApi(page, 502, '<h1>Bad gateway</h1>', VERIFY);
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(codeError(page)).toHaveText('No pudimos verificar tu correo. Intenta de nuevo.');
});

test('HU-CUE-002 · La sesión terminó', async ({ page }) => {
  await mockVerifyError(page, 401, 'unauthorized');
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(expiredDialog(page)).toBeVisible();
  await expect(codeError(page)).toBeEmpty();
});

test('HU-CUE-002 · Un correo ya verificado en otro lado cuenta como éxito', async ({ page }) => {
  await mockResendError(page, 409, 'email_already_verified');
  await openDialog(page);
  await resendButton(page).click();
  await expect(success(page)).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test('HU-CUE-002 · Cerrar el diálogo con un envío en curso', async ({ page }) => {
  const release = await hold(page, VERIFY);
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(verifyButton(page)).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(notice(page)).toBeVisible();
  release();
  await expect(notice(page)).toHaveCount(0);
});

test('HU-CUE-002 · El código no queda en la dirección ni guardado', async ({ page }) => {
  await mockVerifyError(page, 500, 'internal_error');
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(codeError(page)).not.toBeEmpty();
  const kept = await page.evaluate(() =>
    JSON.stringify([
      location.href,
      history.state,
      Object.entries(localStorage),
      Object.entries(sessionStorage),
    ]),
  );
  expect(kept).not.toContain(CODE);
});

test('HU-CUE-002 · Con el correo verificado no hay aviso', async ({ page }) => {
  const contacts = '**/rest/v1/profile_contacts*';
  await page.route(contacts, (route) =>
    route.fulfill({
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*, authorization, apikey',
      },
      json: [{ email: 'ana@correo.com', email_verified_at: '2026-12-24T12:00:00Z' }],
    }),
  );
  const answered = page.waitForResponse(contacts);
  await page.goto('/');
  await (await answered).finished();
  await page.waitForTimeout(300);
  await expect(notice(page)).toHaveCount(0);
});
