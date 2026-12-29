import type { ApiErrorCode } from '@katinails/contracts';
import type { Page } from '@playwright/test';
import { expect, field, mockApi, mockApiError, question } from './register.ts';
import { CODE, codeField } from './verify-email.ts';

export const REQUEST = '**/functions/v1/api/password-resets';
export const CONFIRM = '**/functions/v1/api/password-resets/confirm';
export const EMAIL = 'ana@correo.com';
export const NEW_PASSWORD = 'sol de mayo en la plaza';
const SENT = 'Si el correo está registrado, te enviamos un código';
export const SUCCESS =
  'Listo, cambiaste tu contraseña. Cerramos tu sesión en todos los dispositivos';

export const sendButton = (page: Page) => page.getByRole('button', { name: 'Enviar código' });
export const saveButton = (page: Page) => page.getByRole('button', { name: 'Guardar contraseña' });
export const newPassword = (page: Page) => field(page, 'Contraseña nueva');
export const repeated = (page: Page) => field(page, 'Repite la contraseña');
export const sentText = (page: Page) => page.getByText(SENT, { exact: true });
export const passwordError = (page: Page) => page.locator('#password-error');

/** Estado con que la API responde cada error. */
const STATUS = {
  validation_failed: 400,
  captcha_failed: 400,
  code_expired: 410,
  code_attempts_exceeded: 410,
  code_invalid: 422,
  rate_limited: 429,
  resend_too_soon: 429,
  internal_error: 500,
} as const satisfies Partial<Record<ApiErrorCode, number>>;
type MockedError = keyof typeof STATUS;

export const mockSent = (page: Page) => mockApi(page, 202, {}, REQUEST);
export const mockChanged = (page: Page) => mockApi(page, 200, { passwordChanged: true }, CONFIRM);
export const mockSendError = (page: Page, error: MockedError, details = {}) =>
  mockApiError(page, STATUS[error], error, details, REQUEST);
export const mockConfirmError = (page: Page, error: MockedError, details = {}) =>
  mockApiError(page, STATUS[error], error, details, CONFIRM);

/** Abre "/recover" con la API lista para decir que sí, y espera a que la app arranque. */
export async function openRecover(page: Page) {
  await mockSent(page);
  await mockChanged(page);
  await page.goto('/recover');
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
}

export async function reachCode(page: Page) {
  // "/login" también tiene un campo "Correo": al venir de ahí, puede seguir a la vista.
  await expect(question(page, 'Recupera tu contraseña')).toBeVisible();
  await field(page, 'Correo').fill(EMAIL);
  await sendButton(page).click();
  await expect(sentText(page)).toBeVisible();
}

export async function fillReset(page: Page, password = NEW_PASSWORD) {
  await codeField(page).fill(CODE);
  await newPassword(page).fill(password);
  await repeated(page).fill(password);
}

/** Todo lo que el navegador guarda en disco, y la dirección. */
export const storedText = (page: Page) =>
  page.evaluate(() =>
    JSON.stringify([
      location.href,
      history.state,
      Object.entries(localStorage),
      Object.entries(sessionStorage),
    ]),
  );
