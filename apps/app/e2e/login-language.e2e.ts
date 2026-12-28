// Texto en portugués. cspell:ignore Verificação
import type { Page } from '@playwright/test';
import { heading, selector, storedLocale, watchSaves } from './support/locale.ts';
import { mockSignedIn, signIn } from './support/login.ts';
import { expect, field, PASSWORD, test } from './support/register.ts';
import { notice as verifyNotice } from './support/verify-email.ts';

// Palabras en portugués: valen solo en este archivo.
// cspell:words Entrar Entre conta senha

/** La pantalla quedó en el idioma de la cuenta, sin recargar y sin guardar nada en ella. */
async function expectLocale(page: Page, locale: string, saves: unknown[]) {
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(selector(page)).toHaveValue(locale);
  expect((await storedLocale(page)).account?.locale).toBe(locale);
  expect(saves).toEqual([]);
  await page.reload();
  await expect(selector(page)).toHaveValue(locale);
}

async function signInPortuguese(page: Page) {
  await field(page, 'Email').fill('lucia@correo.com');
  await field(page, 'Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

test.describe('HU-CUE-003 · Cuenta en español', () => {
  test.use({ locale: 'pt-BR', accountLocale: 'es' });

  test('HU-CUE-003 · Con sesión manda el idioma del registro', async ({ page }) => {
    const saves = watchSaves(page);
    await mockSignedIn(page);
    await page.goto('/login');
    await expect(heading(page, 'Entre na sua conta')).toBeVisible();
    await signInPortuguese(page);
    await expect(page).toHaveURL('/');
    await expect(verifyNotice(page)).toBeVisible();
    await expectLocale(page, 'es', saves);
  });

  test('HU-CUE-003 · Lo elegido antes de entrar no pisa el idioma de la cuenta', async ({
    page,
  }) => {
    const saves = watchSaves(page);
    await mockSignedIn(page);
    await page.goto('/login');
    await selector(page).selectOption('en');
    await expect(heading(page, 'Sign in')).toBeVisible();
    await selector(page).selectOption('pt');
    await expect(heading(page, 'Entre na sua conta')).toBeVisible();
    await signInPortuguese(page);
    await expect(page).toHaveURL('/');
    await expectLocale(page, 'es', saves);
    // Vuelve a mandar al cerrar la sesión.
    expect((await storedLocale(page)).phone).toBe('pt');
  });
});

test.describe('HU-CUE-003 · Cuenta en portugués', () => {
  test.use({ accountLocale: 'pt' });

  test('HU-CUE-003 · La preferencia sigue a la clienta en otro dispositivo', async ({ page }) => {
    const saves = watchSaves(page);
    await mockSignedIn(page);
    await page.goto('/login');
    await expect(heading(page, 'Inicia sesión')).toBeVisible();
    await signIn(page);
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('complementary', { name: 'Verificação do email' })).toBeVisible();
    await expectLocale(page, 'pt', saves);
  });
});
