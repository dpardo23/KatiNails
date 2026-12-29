import type { Page } from '@playwright/test';
import { mockSignedIn } from './login.ts';
import { expect, mockApi, SESSION_KEY } from './register.ts';
import { CODE, codeField, mockVerifyError, openDialog, openSignedIn } from './verify-email.ts';

export const AUTH_LOGOUT = '**/auth/v1/logout*';
export const AUTH_TOKEN = '**/auth/v1/token*';

export const logoutButton = (page: Page) => page.getByRole('button', { name: 'Cerrar sesión' });
export const loggedOut = (page: Page) => page.getByText('Cerraste tu sesión', { exact: true });
export const expiredDialog = (page: Page) => page.getByRole('dialog', { name: 'Tu sesión venció' });

export const mockLogout = (page: Page) => mockApi(page, 200, {}, AUTH_LOGOUT);
/** El servidor ya no renueva la sesión guardada. */
export const mockRenewalRejected = (page: Page) =>
  mockApi(page, 400, { error_code: 'refresh_token_not_found', msg: 'x' }, AUTH_TOKEN);

/** Lo que queda en el teléfono y en la pestaña. */
export const kept = (page: Page) =>
  page.evaluate((key) => {
    const draft = localStorage.getItem('katinails.draft');
    return {
      session: sessionStorage.getItem(key) ?? localStorage.getItem(key),
      draft: draft === null ? null : (JSON.parse(draft) as { accountId: string; value: string }),
      accountLocale: localStorage.getItem('katinails.account-locale'),
    };
  }, SESSION_KEY);

/** Entra desde el diálogo. El correo ya está escrito. */
export async function signInFromDialog(page: Page, password: string) {
  const dialog = expiredDialog(page);
  await dialog.getByLabel('Contraseña', { exact: true }).fill(password);
  await dialog.getByRole('button', { name: 'Entrar' }).click();
}

export const DESIGN = '/?design=flores&step=5';
export const LOGIN_FOR_DESIGN = `/login?returnTo=${encodeURIComponent(DESIGN)}`;

/** Escribe el código con la sesión ya vencida: el envío pide entrar de nuevo. */
export async function expireWhileSending(page: Page, error = 'session_expired') {
  await mockRenewalRejected(page);
  await mockVerifyError(page, 401, error);
  await mockSignedIn(page);
  await openSignedIn(page, DESIGN);
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(expiredDialog(page)).toBeVisible();
  await expect(expiredDialog(page).getByText('Comprobación de seguridad lista')).toBeVisible();
}

/** Cuenta de cada sesión que se pidió cerrar en el servidor. */
export function watchClosed(page: Page) {
  const closed: unknown[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST' || !request.url().includes('/logout?scope=local')) return;
    const claims = request.headers()['authorization']?.split('.')[1] ?? '';
    closed.push((JSON.parse(Buffer.from(claims, 'base64url').toString()) as { sub: string }).sub);
  });
  return closed;
}
