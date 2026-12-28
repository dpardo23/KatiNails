import type { Page } from '@playwright/test';
import {
  boxOf,
  expectNoAxeProblems,
  outsideWidth,
  shortTargets,
  textSizes,
} from './support/layout.ts';
import { keepSession, loginButton, mockSignInError, openLogin, signIn } from './support/login.ts';
import { expect, field, PASSWORD, question, test } from './support/register.ts';

// Palabras en portugués: valen solo en este archivo.
// cspell:words conectada conta entre esqueceu incorretos segurança senha tente verificação

const alert = (page: Page) => page.getByRole('alert');

test('HU-CUE-003 · Accesibilidad: axe sin fallas, también con errores', async ({ page }) => {
  await openLogin(page);
  // axe mide también el contraste: 4,5:1 en el texto.
  await expectNoAxeProblems(page);
  await loginButton(page).click();
  await expect(page.locator('#password-error')).not.toBeEmpty();
  await expectNoAxeProblems(page);
  await mockSignInError(page, 401, 'invalid_credentials');
  await signIn(page);
  await expect(alert(page)).toBeVisible();
  await expectNoAxeProblems(page);
  await mockSignInError(page, 429, 'rate_limited', { retryAfter: 120 });
  await signIn(page);
  await expect(alert(page)).toContainText('2 min');
  await expectNoAxeProblems(page);
});

test('HU-CUE-003 · Accesibilidad: etiquetas, autocompletado y errores anunciados', async ({
  page,
}) => {
  await openLogin(page);
  await expect(page).toHaveTitle('Inicia sesión en Katinails');
  await expect(question(page, 'Inicia sesión')).toBeFocused();
  await expect(page.getByRole('form', { name: 'Inicia sesión' })).toBeVisible();
  for (const [label, autocomplete] of [
    ['Correo', 'email'],
    ['Contraseña', 'current-password'],
  ] as const) {
    const tag = page.locator('label').filter({ hasText: label });
    await expect(tag).toBeVisible();
    await field(page, label).fill('x');
    await expect(tag).toBeVisible();
    await expect(field(page, label)).toHaveAttribute('autocomplete', autocomplete);
  }
  await loginButton(page).click();
  await expect(field(page, 'Correo')).toHaveAttribute('aria-invalid', 'true');
  await expect(field(page, 'Correo')).toHaveAccessibleDescription('Al correo le falta la @');

  await mockSignInError(page, 401, 'invalid_credentials');
  await signIn(page);
  await expect(alert(page)).toBeVisible();
  await expect(field(page, 'Contraseña')).toHaveAccessibleDescription(
    'Correo o contraseña incorrectos',
  );
});

test('HU-CUE-003 · Accesibilidad: el botón "ojo" dice lo que hace', async ({ page }) => {
  await openLogin(page);
  await field(page, 'Contraseña').fill(PASSWORD);
  await expect(field(page, 'Contraseña')).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await expect(field(page, 'Contraseña')).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Ocultar contraseña' }).click();
  await expect(field(page, 'Contraseña')).toHaveAttribute('type', 'password');
});

test('HU-CUE-003 · Accesibilidad: todo el formulario con el teclado, en orden', async ({
  page,
  browserName,
}) => {
  await openLogin(page);
  // Safari solo pasa por los enlaces con Option + Tab.
  const next = () => page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await next();
  await expect(field(page, 'Correo')).toBeFocused();
  await page.keyboard.type('ana@correo.com');
  await next();
  await expect(field(page, 'Contraseña')).toBeFocused();
  await page.keyboard.type(PASSWORD);
  await next();
  await expect(page.getByRole('button', { name: 'Mostrar contraseña' })).toBeFocused();
  await next();
  await expect(keepSession(page)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(keepSession(page)).toBeChecked();
  await next();
  await expect(page.getByRole('link', { name: '¿Olvidaste tu contraseña?' })).toBeFocused();
  await next();
  await expect(loginButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/');
});

async function expectGoodLayout(page: Page) {
  // El título, el logotipo a 20 px, y el resto a 16 o 14.
  const sizes = await page.evaluate(textSizes);
  expect(sizes.filter((size) => size < 0.875)).toEqual([]);
  expect(sizes.length).toBeLessThanOrEqual(4);
  await expect.poll(() => outsideWidth(page)).toEqual([]);
  expect(await page.evaluate(shortTargets)).toEqual([]);
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extra).toBe(0);
  // Una columna, y una sola acción principal.
  const [email, password] = [
    await boxOf(field(page, 'Correo')),
    await boxOf(field(page, 'Contraseña')),
  ];
  expect(password.x).toBe(email.x);
  expect(password.y).toBeGreaterThanOrEqual(email.y + email.height);
  expect(email.width).toBeLessThanOrEqual(640);
  await expect(page.locator('main .button-primary')).toHaveCount(1);
  await expect(loginButton(page)).toHaveAttribute('type', 'submit');
  for (const control of [field(page, 'Correo'), field(page, 'Contraseña'), loginButton(page)]) {
    await expect(control).toHaveCSS('font-size', '16px');
  }
}

for (const [width, height] of [
  [375, 667],
  [820, 1180],
  [1180, 820],
  [1440, 900],
] as const) {
  test(`HU-CUE-003 · Diseño a ${String(width)} × ${String(height)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openLogin(page);
    await expectGoodLayout(page);
    await expect(loginButton(page)).toBeInViewport({ ratio: 1 });
    await loginButton(page).click();
    await expect(page.locator('#password-error')).not.toBeEmpty();
    await expectGoodLayout(page);
    await mockSignInError(page, 500, 'internal_error');
    await signIn(page);
    await expect(alert(page)).toBeVisible();
    await expectGoodLayout(page);
  });
}

test.describe('HU-CUE-003 · Idiomas', () => {
  test.use({ locale: 'pt-BR' });

  test('HU-CUE-003 · navegador en portugués', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByText('Verificação de segurança pronta')).toBeVisible();
    await expect(question(page, 'Entre na sua conta')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Continuar conectada' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Esqueceu sua senha?' })).toBeVisible();
    await mockSignInError(page, 401, 'invalid_credentials');
    await field(page, 'Email').fill('ana@correo.com');
    await field(page, 'Senha').fill(PASSWORD);
    await loginButton(page).click();
    await expect(alert(page)).toHaveText('Email ou senha incorretos');
    await mockSignInError(page, 429, 'rate_limited', { retryAfter: 120 });
    await field(page, 'Senha').fill(PASSWORD);
    await loginButton(page).click();
    await expect(alert(page)).toContainText('Tente de novo em 2 min');
  });
});
