import type { Page } from '@playwright/test';
import { openLogin, signIn } from './support/login.ts';
import { expect, field, hold, question, storeSession, test } from './support/register.ts';
import {
  CONFIRM,
  EMAIL,
  fillReset,
  mockConfirmError,
  mockSendError,
  NEW_PASSWORD,
  newPassword,
  openRecover,
  passwordError,
  reachCode,
  repeated,
  saveButton,
  sendButton,
  storedText,
  SUCCESS,
} from './support/recover.ts';
import {
  kept,
  loggedOut,
  mockLogout,
  mockRenewalRejected,
  watchClosed,
} from './support/session.ts';
import { CODE, codeError, codeField, notice, resendButton, watch } from './support/verify-email.ts';

/** "/login" con el correo y el aviso de éxito, sin otro aviso: ni ahora ni al recargar. */
async function expectOnlySuccess(page: Page) {
  const expectNoDeparture = async () => {
    await expect(page.getByText('Tu sesión venció')).toHaveCount(0);
    await expect(loggedOut(page)).toHaveCount(0);
  };
  await expect(page).toHaveURL('/login');
  await expect(field(page, 'Correo')).toHaveValue(EMAIL);
  await expect(page.getByText(SUCCESS)).toBeVisible();
  await expectNoDeparture();
  await page.waitForTimeout(300);
  await expect(page.getByText(SUCCESS)).toBeVisible();
  await page.reload();
  await expect(question(page, 'Inicia sesión')).toBeVisible();
  await expectNoDeparture();
}

test.beforeEach(async ({ page }) => {
  await openRecover(page);
});

test('HU-CUE-006 · Dos pasos', async ({ page }) => {
  const sent = watch(page, '/password-resets');
  await expect(question(page, 'Recupera tu contraseña')).toBeVisible();
  await expect(page).toHaveTitle('Recupera tu contraseña en Katinails');
  await reachCode(page);
  await expect(page).toHaveURL('/recover');
  await expect(codeField(page)).toBeVisible();
  await expect(newPassword(page)).toBeVisible();
  await expect(repeated(page)).toBeVisible();
  await expect(page.getByText(EMAIL)).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0]?.body).toEqual({ email: EMAIL, turnstileToken: 'ficha-1' });
  expect(sent[0]?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
});

test('HU-CUE-006 · Correo ya escrito', async ({ page }) => {
  await openLogin(page);
  await field(page, 'Correo').fill(EMAIL);
  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
  await expect(question(page, 'Recupera tu contraseña')).toBeVisible();
  await expect(field(page, 'Correo')).toHaveValue(EMAIL);
  // De vuelta, sigue escrito.
  await page.getByRole('link', { name: 'Volver a iniciar sesión' }).click();
  await expect(question(page, 'Inicia sesión')).toBeVisible();
  await expect(field(page, 'Correo')).toHaveValue(EMAIL);
});

test('HU-CUE-006 · Correo vacío o mal escrito', async ({ page }) => {
  const sent = watch(page, '/password-resets');
  for (const [email, message] of [
    ['', 'Escribe tu correo'],
    ['ana', 'Al correo le falta la @'],
  ] as const) {
    await field(page, 'Correo').fill(email);
    await sendButton(page).click();
    await expect(page.locator('#email-error')).toHaveText(message);
    await expect(field(page, 'Correo')).toBeFocused();
  }
  expect(sent).toHaveLength(0);
});

test('HU-CUE-006 · Corregir el correo', async ({ page }) => {
  const sent = watch(page, '/password-resets');
  await reachCode(page);
  await page.getByRole('button', { name: 'Cambiar correo' }).click();
  await expect(field(page, 'Correo')).toBeFocused();
  await expect(field(page, 'Correo')).toHaveValue(EMAIL);
  await field(page, 'Correo').fill('lia@correo.com');
  await sendButton(page).click();
  await expect(page.getByText('lia@correo.com')).toBeVisible();
  expect(sent.map(({ body }) => (body as { email: string }).email)).toEqual([
    EMAIL,
    'lia@correo.com',
  ]);
});

for (const [name, error, details, message] of [
  ['vencido', 'code_expired', {}, 'Este código ya no sirve. Pide uno nuevo'],
  ['agotado', 'code_attempts_exceeded', {}, 'Este código ya no sirve. Pide uno nuevo'],
  [
    'incorrecto',
    'code_invalid',
    { attemptsLeft: 4 },
    'El código no es correcto. Te quedan 4 intentos',
  ],
] as const) {
  test(`HU-CUE-006 · Código incorrecto o vencido: ${name}`, async ({ page }) => {
    await mockConfirmError(page, error, details);
    await reachCode(page);
    await fillReset(page);
    await saveButton(page).click();
    await expect(codeError(page)).toHaveText(message);
    await expect(codeField(page)).toBeFocused();
    await expect(codeField(page)).toHaveValue('');
    await expect(codeField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(newPassword(page)).toHaveValue(NEW_PASSWORD);
    await expect(repeated(page)).toHaveValue(NEW_PASSWORD);
  });
}

test('HU-CUE-006 · Cuenta regresiva del reenvío', async ({ page }) => {
  const sent = watch(page, '/password-resets');
  const start = new Date();
  await page.clock.setFixedTime(start);
  await reachCode(page);
  await page.clock.setFixedTime(new Date(start.getTime() + 20_000));
  await expect(resendButton(page)).toHaveText('Enviar un código nuevo en 40 s');
  await expect(resendButton(page)).toBeDisabled();

  await page.clock.setFixedTime(new Date(start.getTime() + 60_000));
  await expect(resendButton(page)).toHaveText('Enviar un código nuevo');
  await codeField(page).fill('12');
  await resendButton(page).click();
  await expect(resendButton(page)).toHaveText('Enviar un código nuevo en 60 s');
  // El código de antes ya no sirve.
  await expect(codeField(page)).toHaveValue('');
  await expect(codeField(page)).toBeFocused();
  // Con la misma llave, la API daría por enviado un correo que no sale.
  const [first, second] = sent;
  expect(second?.headers['idempotency-key']).not.toBe(first?.headers['idempotency-key']);
  expect(second?.body).toEqual({ email: EMAIL, turnstileToken: 'ficha-2' });
});

test('HU-CUE-006 · Con un código reciente, sigue al segundo paso', async ({ page }) => {
  await page.clock.setFixedTime(new Date());
  await mockSendError(page, 'resend_too_soon', { retryAfter: 30 });
  await reachCode(page);
  await expect(resendButton(page)).toHaveText('Enviar un código nuevo en 30 s');
  await expect(codeField(page)).toBeFocused();
});

test('HU-CUE-006 · Guardar sin completar lleva al primer dato que falta', async ({ page }) => {
  const sent = watch(page, '/password-resets/confirm');
  await reachCode(page);
  await saveButton(page).click();
  await expect(codeError(page)).toHaveText('Escribe los 6 dígitos del código');
  await expect(codeField(page)).toBeFocused();
  await codeField(page).fill(CODE);
  await newPassword(page).fill('Ab1!');
  await saveButton(page).click();
  await expect(passwordError(page)).toHaveText('Falta: 8 caracteres');
  await expect(newPassword(page)).toBeFocused();
  await newPassword(page).fill(NEW_PASSWORD);
  await saveButton(page).click();
  await expect(page.locator('#confirmPassword-error')).toHaveText('Repite la contraseña');
  await expect(repeated(page)).toBeFocused();
  expect(sent).toHaveLength(0);
});

test('HU-CUE-006 · Éxito', async ({ page }) => {
  const sent = watch(page, '/password-resets/confirm');
  await reachCode(page);
  await fillReset(page);
  expect(await storedText(page)).not.toMatch(new RegExp(`${EMAIL}|${NEW_PASSWORD}|${CODE}`));
  await saveButton(page).click();
  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('status').filter({ hasText: SUCCESS })).toBeVisible();
  await expect(field(page, 'Correo')).toHaveValue(EMAIL);
  expect(await storedText(page)).not.toMatch(new RegExp(`${EMAIL}|${NEW_PASSWORD}|${CODE}`));
  expect(sent.map(({ body }) => body)).toEqual([
    { email: EMAIL, code: CODE, password: NEW_PASSWORD, turnstileToken: 'ficha-2' },
  ]);
  // El aviso no sale de "/login", y el formulario no queda en el historial.
  await page.getByRole('link', { name: 'Crea una' }).click();
  await expect(question(page, '¿Cómo te llamas?')).toBeVisible();
  await expect(page.getByText(SUCCESS)).toHaveCount(0);
});

for (const [name, sub] of [
  ['la sesión abierta', undefined],
  ['la sesión de otra cuenta', 'bea'],
] as const) {
  test(`HU-CUE-006 · Con ${name} en este teléfono, se cierra y llega a "/login"`, async ({
    page,
  }) => {
    await mockLogout(page);
    const closed = watchClosed(page);
    await storeSession(page, sub ? { sub } : {});
    await openRecover(page);
    await reachCode(page);
    await fillReset(page);
    await saveButton(page).click();
    await expectOnlySuccess(page);
    expect(await storedText(page)).not.toContain('refresco');
    await expect.poll(() => closed).toHaveLength(1);
    if (sub) expect(closed).toEqual([sub]);
  });
}

test('HU-CUE-006 · Con la sesión ya vencida, "/login" solo dice que cambió la contraseña', async ({
  page,
}) => {
  await mockRenewalRejected(page);
  await storeSession(page, {}, -60);
  await openRecover(page);
  await expect.poll(async () => (await kept(page)).session).toBeNull();
  await reachCode(page);
  await fillReset(page);
  await saveButton(page).click();
  await expectOnlySuccess(page);
});

test('HU-CUE-006 · Doble toque', async ({ page }) => {
  const sent = watch(page, '/password-resets/confirm');
  const release = await hold(page, CONFIRM);
  await reachCode(page);
  await fillReset(page);
  await saveButton(page).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(saveButton(page)).toBeDisabled();
  await expect.poll(() => sent.length).toBe(1);
  release();
  await expect(page).toHaveURL('/login');
  expect(sent).toHaveLength(1);
});

test('HU-CUE-006 · Quien se va mientras espera, se queda donde fue', async ({ page }) => {
  const release = await hold(page, CONFIRM);
  await reachCode(page);
  await fillReset(page);
  const asked = page.waitForRequest(CONFIRM);
  await saveButton(page).click();
  await asked;
  await page.getByRole('link', { name: 'Katinails, ir al inicio' }).click();
  await expect(page).toHaveURL('/');
  const answered = page.waitForResponse(CONFIRM);
  release();
  await answered;
  await page.waitForTimeout(300);
  await expect(page).toHaveURL('/');
});

test('HU-CUE-006 · Una respuesta tardía no toca la sesión que se abrió después', async ({
  page,
}) => {
  await openLogin(page);
  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
  await reachCode(page);
  await fillReset(page);
  const release = await hold(page, CONFIRM);
  const asked = page.waitForRequest(CONFIRM);
  await saveButton(page).click();
  await asked;
  await page.goBack();
  await signIn(page);
  await expect(page).toHaveURL('/');
  await expect(notice(page)).toBeVisible();
  const answered = page.waitForResponse(CONFIRM);
  release();
  await answered;
  await page.waitForTimeout(300);
  expect(await storedText(page)).toContain('refresco');
  await expect(notice(page)).toBeVisible();
});

test('HU-CUE-006 · Con una barra al final de la dirección también llega a "/login"', async ({
  page,
}) => {
  await page.goto('/recover/');
  await reachCode(page);
  await fillReset(page);
  await saveButton(page).click();
  await expect(page).toHaveURL('/login');
});
