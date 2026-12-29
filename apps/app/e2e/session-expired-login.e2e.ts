// Textos en portugués. cspell:ignore Escrever sessão expirou Mais
import type { Page } from '@playwright/test';
import { boxOf, expectNoAxeProblems, settled } from './support/layout.ts';
import { mockSignInError, openLogin, signIn } from './support/login.ts';
import { expect, field, question, storeSession, test } from './support/register.ts';
import {
  AUTH_TOKEN,
  expireWhileSending,
  expiredDialog,
  loggedOut,
  logoutButton,
  mockLogout,
  mockRenewalRejected,
} from './support/session.ts';
import { mockVerifyError, openSignedIn } from './support/verify-email.ts';

const expired = (page: Page) => page.getByRole('status').filter({ hasText: 'Tu sesión venció' });

async function openExpiredProfile(page: Page) {
  await mockRenewalRejected(page);
  await storeSession(page, {}, -60);
  await page.goto('/profile');
  await expect(question(page, 'Inicia sesión')).toBeVisible();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
}

test.describe('HU-CUE-004 · "/login" dice que la sesión venció', () => {
  test('HU-CUE-004 · al navegar, una sola vez y hasta que se envía', async ({ page }) => {
    await openExpiredProfile(page);
    await expect(expired(page)).toBeVisible();
    await expect(question(page, 'Inicia sesión')).toBeFocused();
    await expect(question(page, 'Inicia sesión')).toHaveAccessibleDescription('Tu sesión venció');
    await expectNoAxeProblems(page);
    await mockSignInError(page, 401, 'invalid_credentials');
    await signIn(page);
    await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos');
    await expect(expired(page)).toHaveCount(0);
    await page.reload();
    await expect(question(page, 'Inicia sesión')).toBeVisible();
    await expect(expired(page)).toHaveCount(0);
  });

  test('HU-CUE-004 · al cerrar el diálogo sin entrar', async ({ page }) => {
    await expireWhileSending(page);
    await expiredDialog(page).getByRole('button', { name: 'Más tarde' }).click();
    await expect(expired(page)).toBeVisible();
    await expect(question(page, 'Inicia sesión')).toHaveAccessibleDescription('Tu sesión venció');
  });

  test('HU-CUE-004 · el formulario queda en el mismo lugar', async ({ page }) => {
    await openLogin(page);
    await settled(page);
    const { y } = await boxOf(field(page, 'Correo'));
    await openExpiredProfile(page);
    await settled(page);
    expect((await boxOf(field(page, 'Correo'))).y).toBe(y);
  });
});

test.describe('HU-CUE-004 · "/login" no dice que la sesión venció', () => {
  for (const path of ['/login', '/profile']) {
    test(`HU-CUE-004 · al abrir ${path} sin haber tenido sesión`, async ({ page }) => {
      await page.goto(path);
      await expect(question(page, 'Inicia sesión')).toBeVisible();
      await expect(expired(page)).toHaveCount(0);
    });
  }

  test('HU-CUE-004 · después de "Cerrar sesión"', async ({ page }) => {
    await mockLogout(page);
    await openSignedIn(page, '/profile');
    await logoutButton(page).click();
    await expect(loggedOut(page)).toBeVisible();
    await expect(expired(page)).toHaveCount(0);
  });

  test('HU-CUE-004 · sin red', async ({ page }) => {
    await page.route(AUTH_TOKEN, (route) => route.abort());
    await storeSession(page, {}, -60);
    await page.goto('/login');
    await expect(question(page, 'Inicia sesión')).toBeVisible();
    await expect(expired(page)).toHaveCount(0);
  });
});

test.describe('HU-CUE-004 · Sin sesión rige el idioma del teléfono', () => {
  test.use({ accountLocale: 'pt' });

  test('HU-CUE-004 · al cerrar el diálogo, la cuenta está en portugués', async ({ page }) => {
    await mockRenewalRejected(page);
    await mockVerifyError(page, 401, 'session_expired');
    await openSignedIn(page);
    await page.getByRole('button', { name: 'Escrever o código' }).click();
    await page.getByRole('textbox', { name: 'Código' }).pressSequentially('482913');
    const sheet = page.getByRole('dialog', { name: 'Sua sessão expirou' });
    await sheet.getByRole('button', { name: 'Mais tarde' }).click();
    await expect(question(page, 'Inicia sesión')).toBeVisible();
    await expect(expired(page)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await page.reload();
    await expect(question(page, 'Inicia sesión')).toBeVisible();
  });
});
