import type { Page } from '@playwright/test';
import { expect, field, mockApi, REQUEST_ID, test } from './support/register.ts';
import {
  CONFIRM,
  EMAIL,
  fillReset,
  mockChanged,
  mockConfirmError,
  mockSendError,
  mockSent,
  NEW_PASSWORD,
  newPassword,
  openRecover,
  reachCode,
  repeated,
  REQUEST,
  saveButton,
  sendButton,
} from './support/recover.ts';
import { CODE, codeError, codeField, resendButton, watch } from './support/verify-email.ts';

const alert = (page: Page) => page.getByRole('alert');
const offline = (page: Page) => page.getByText('Sin conexión', { exact: true });

test.beforeEach(async ({ page }) => {
  await openRecover(page);
});

test('HU-CUE-006 · Límite superado', async ({ page }) => {
  await mockSendError(page, 'rate_limited', { retryAfter: 600 });
  await field(page, 'Correo').fill(EMAIL);
  await sendButton(page).click();
  await expect(alert(page)).toContainText('Intenta de nuevo en 10 min');
  await expect(alert(page)).toBeFocused();
  await expect(field(page, 'Correo')).toHaveValue(EMAIL);

  await mockSent(page);
  await reachCode(page);
  await expect(alert(page)).toHaveCount(0);
  await mockConfirmError(page, 'rate_limited', { retryAfter: 600 });
  await fillReset(page);
  await saveButton(page).click();
  await expect(alert(page)).toContainText('Intenta de nuevo en 10 min');
  await expect(codeField(page)).toHaveValue(CODE);
  await expect(newPassword(page)).toHaveValue(NEW_PASSWORD);
});

test('HU-CUE-006 · Sin conexión', async ({ page, context }) => {
  await field(page, 'Correo').fill(EMAIL);
  await context.setOffline(true);
  await expect(offline(page)).toBeVisible();
  await expect(sendButton(page)).toBeDisabled();
  await expect(field(page, 'Correo')).toHaveValue(EMAIL);
  await expect(alert(page)).toHaveCount(0);
  await context.setOffline(false);

  await reachCode(page);
  await fillReset(page);
  await context.setOffline(true);
  await expect(offline(page)).toBeVisible();
  await expect(saveButton(page)).toBeDisabled();
  await expect(resendButton(page)).toBeDisabled();
  await expect(codeField(page)).toHaveValue(CODE);
  await expect(page.getByText(EMAIL)).toBeVisible();
  await expect(newPassword(page)).toHaveValue('');
  await expect(repeated(page)).toHaveValue('');
  await expect(alert(page)).toHaveText(/^Por seguridad borramos la contraseña/);

  await context.setOffline(false);
  await expect(offline(page)).toBeHidden();
  await fillReset(page);
  await expect(alert(page)).toHaveCount(0);
  await saveButton(page).click();
  await expect(page).toHaveURL('/login');
});

test('HU-CUE-006 · Se corta la conexión durante el envío', async ({ page }) => {
  const sent = watch(page, '/password-resets/confirm');
  await page.route(CONFIRM, (route) => route.abort('connectionreset'));
  await reachCode(page);
  await fillReset(page);
  await saveButton(page).click();
  await expect(alert(page)).toContainText('No pudimos conectarnos');
  await expect(newPassword(page)).toHaveValue(NEW_PASSWORD);
  await mockChanged(page);
  await saveButton(page).click();
  await expect(page).toHaveURL('/login');
  // El mismo intento: la API responde lo que ya hizo.
  const [first] = sent;
  const last = sent.at(-1);
  expect(sent.length).toBeGreaterThan(1);
  expect(last?.body).toEqual(first?.body);
  expect(last?.headers['idempotency-key']).toBe(first?.headers['idempotency-key']);
});

test('HU-CUE-006 · Error interno al guardar: el código se conserva y se puede reintentar', async ({
  page,
}) => {
  const sent = watch(page, '/password-resets/confirm');
  await mockConfirmError(page, 'internal_error');
  await reachCode(page);
  await fillReset(page);
  await saveButton(page).click();
  await expect(alert(page)).toHaveText(
    `No pudimos cambiar tu contraseña. Intenta de nuevo. Código: ${REQUEST_ID}`,
  );
  await expect(alert(page)).toBeFocused();
  await expect(codeError(page)).toBeEmpty();
  await expect(codeField(page)).toHaveValue(CODE);
  await expect(newPassword(page)).toHaveValue(NEW_PASSWORD);

  // Si el código se gastó, lo dice la API en el siguiente intento.
  await mockConfirmError(page, 'code_expired');
  await saveButton(page).click();
  await expect(codeError(page)).toHaveText('Este código ya no sirve. Pide uno nuevo');
  await expect(codeField(page)).toHaveValue('');
  await expect(alert(page)).toHaveCount(0);
  // El mismo intento: la API soltó la llave al fallar y lo vuelve a hacer.
  expect(sent).toHaveLength(2);
  expect(sent[1]?.body).toEqual(sent[0]?.body);
  expect(sent[1]?.headers['idempotency-key']).toBe(sent[0]?.headers['idempotency-key']);
});

test('HU-CUE-006 · Error al enviar el código', async ({ page }) => {
  await mockSendError(page, 'internal_error');
  await field(page, 'Correo').fill(EMAIL);
  await sendButton(page).click();
  await expect(alert(page)).toHaveText(
    `No pudimos enviar el código. Intenta de nuevo. Código: ${REQUEST_ID}`,
  );
  await page.route(REQUEST, (route) => route.abort('connectionreset'));
  await sendButton(page).click();
  await expect(alert(page)).toContainText('No pudimos conectarnos');
  await mockSendError(page, 'captcha_failed');
  await sendButton(page).click();
  await expect(alert(page)).toHaveText(/no eres un robot/);
  await mockSent(page);
  await sendButton(page).click();
  await expect(codeField(page)).toBeFocused();
});

test('HU-CUE-006 · El primer envío y el reenvío tienen su propio texto de falla', async ({
  page,
}) => {
  const start = new Date();
  await page.clock.setFixedTime(start);
  await mockApi(page, 502, '<h1>Bad gateway</h1>', REQUEST);
  await field(page, 'Correo').fill(EMAIL);
  await sendButton(page).click();
  await expect(alert(page)).toHaveText('No pudimos enviar el código. Intenta de nuevo.');
  await expect(alert(page)).toBeFocused();

  await mockSent(page);
  await reachCode(page);
  await page.clock.setFixedTime(new Date(start.getTime() + 60_000));
  await mockApi(page, 502, '<h1>Bad gateway</h1>', REQUEST);
  await resendButton(page).click();
  await expect(alert(page)).toHaveText('No pudimos enviar un código nuevo. Intenta de nuevo.');
  await mockSendError(page, 'internal_error');
  await resendButton(page).click();
  await expect(alert(page)).toHaveText(
    `No pudimos enviar un código nuevo. Intenta de nuevo. Código: ${REQUEST_ID}`,
  );
});
