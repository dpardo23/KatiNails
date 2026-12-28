import type { Page } from '@playwright/test';
import { expect, field, mockApi, mockApiError, PASSWORD, signedIn } from './register.ts';

export const SESSIONS = '**/functions/v1/api/sessions';

export const loginButton = (page: Page) => page.getByRole('button', { name: 'Entrar' });
export const keepSession = (page: Page) =>
  page.getByRole('checkbox', { name: 'Mantener sesión iniciada' });

export const mockSignedIn = (page: Page, claims?: Record<string, unknown>, details = {}) =>
  mockApi(page, 201, { ...signedIn(claims), ...details }, SESSIONS);
export const mockSignInError = (page: Page, status: number, error: string, details = {}) =>
  mockApiError(page, status, error, details, SESSIONS);

/** Abre "/login" y espera a que la app arranque: otra navegación no se cruza con la suya. */
export async function openLogin(page: Page, search = '') {
  await mockSignedIn(page);
  await page.goto(`/login${search}`);
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
}

export async function fillLogin(page: Page, password = PASSWORD) {
  await field(page, 'Correo').fill('ana@correo.com');
  await field(page, 'Contraseña').fill(password);
}

export async function signIn(page: Page) {
  await fillLogin(page);
  await loginButton(page).click();
}
