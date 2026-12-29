// Textos en portugués. cspell:ignore Escrever sessão expirou Mais conta
import type { Page } from '@playwright/test';
import { boxOf, expectNoAxeProblems, settled } from './support/layout.ts';
import { mockSignInError, openLogin, signIn } from './support/login.ts';
import { expect, field, question, SESSION_KEY, storeSession, test } from './support/register.ts';
import { seenTexts, watchTexts } from './support/seen-texts.ts';
import {
  AUTH_TOKEN,
  expireWhileSending,
  expiredDialog,
  kept,
  loggedOut,
  logoutButton,
  mockLogout,
  mockRenewalRejected,
} from './support/session.ts';
import { mockVerifyError, notice, openSignedIn } from './support/verify-email.ts';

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

test.describe('HU-CUE-004 · La sesión vence con el perfil abierto y la persona recarga', () => {
  for (const place of ['localStorage', 'sessionStorage'] as const) {
    test(`HU-CUE-004 · guardada en ${place}, "/login" lo dice una vez`, async ({ page }) => {
      await mockRenewalRejected(page);
      await storeSession(page);
      await page.evaluate(
        ([key, to]) => {
          const saved = localStorage.getItem(key) ?? '';
          localStorage.removeItem(key);
          window[to].setItem(key, saved);
        },
        [SESSION_KEY, place] as const,
      );
      await page.goto('/profile');
      await expect(question(page, 'Perfil')).toBeVisible();
      // La sesión ya se leyó.
      await expect(notice(page)).toBeVisible();
      // El token vence: al volver a la pestaña, se renueva sola y el servidor la rechaza.
      await page.evaluate(
        ([key, from]) => {
          const saved = JSON.parse(window[from].getItem(key) ?? '') as object;
          window[from].setItem(key, JSON.stringify({ ...saved, expires_at: 1 }));
          window.dispatchEvent(new Event('visibilitychange'));
        },
        [SESSION_KEY, place] as const,
      );
      await expect.poll(async () => (await kept(page)).session).toBeNull();
      await page.reload();
      await expect(expired(page)).toBeVisible();
      await expect(question(page, 'Inicia sesión')).toBeFocused();
      await page.reload();
      await expect(question(page, 'Inicia sesión')).toBeVisible();
      await expect(expired(page)).toHaveCount(0);
    });
  }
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

  test('HU-CUE-004 · si se cerró desde otra pestaña', async ({ page }) => {
    await openSignedIn(page, '/profile');
    const other = await page.context().newPage();
    await storeSession(other);
    await other.evaluate((key) => {
      localStorage.removeItem(key);
    }, SESSION_KEY);
    await expect(question(page, 'Inicia sesión')).toBeVisible();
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

test.describe('HU-CUE-004 · "/login" se ve desde el principio en el idioma del teléfono', () => {
  test.use({ accountLocale: 'es', locale: 'pt-BR' });

  test('HU-CUE-004 · al cerrar el diálogo, la cuenta está en español', async ({ page }) => {
    await watchTexts(page);
    await page.route('**/assets/pt-*.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.continue();
    });
    await expireWhileSending(page);
    await expiredDialog(page).getByRole('button', { name: 'Más tarde' }).click();
    await expect(question(page, 'Entre na sua conta')).toBeVisible();
    expect(await seenTexts(page)).not.toContain('Inicia sesión');
  });
});
