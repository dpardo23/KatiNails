import type { Page } from '@playwright/test';
import { expect, mockApi, mockApiError, storeSession } from './register.ts';

export const VERIFY = '**/functions/v1/api/email-verifications';
export const RESEND = '**/functions/v1/api/email-verification-codes';
export const CODE = '482913';

export const notice = (page: Page) =>
  page.getByRole('complementary', { name: 'Verificación del correo' });
export const dialog = (page: Page) => page.getByRole('dialog', { name: 'Verifica tu correo' });
export const codeField = (page: Page) => page.getByRole('textbox', { name: 'Código' });
export const verifyButton = (page: Page) => page.getByRole('button', { name: 'Verificar' });
export const resendButton = (page: Page) =>
  page.getByRole('button', { name: /^Enviar un código nuevo/ });
export const codeError = (page: Page) => page.locator('#code-error');
export const success = (page: Page) =>
  page.getByRole('heading', { name: 'Listo, tu correo está verificado' });

export const mockVerified = (page: Page) => mockApi(page, 200, { emailVerified: true }, VERIFY);
export const mockResent = (page: Page) => mockApi(page, 202, {}, RESEND);
export const mockVerifyError = (page: Page, status: number, error: string, details = {}) =>
  mockApiError(page, status, error, details, VERIFY);
export const mockResendError = (page: Page, status: number, error: string, details = {}) =>
  mockApiError(page, status, error, details, RESEND);

/** Abre una pantalla con la sesión de una clienta sin verificar. */
export async function openSignedIn(page: Page, path = '/') {
  await storeSession(page);
  await page.goto(path);
  // La app ya arrancó: otra navegación no se cruza con la suya.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

export async function openDialog(page: Page) {
  await page.getByRole('button', { name: 'Escribir el código' }).click();
  await expect(dialog(page)).toBeVisible();
}

/** Cada envío a una dirección: su cuerpo y sus encabezados. */
export function watch(page: Page, path: string) {
  const sent: { body: unknown; headers: Record<string, string> }[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST' || !request.url().endsWith(path)) return;
    sent.push({ body: request.postDataJSON(), headers: request.headers() });
  });
  return sent;
}
