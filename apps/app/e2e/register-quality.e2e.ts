import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import {
  accept,
  acceptLegal,
  expect,
  field,
  fillForm,
  mockApiError,
  submitButton,
  test,
} from './support/register.ts';

async function expectNoAxeProblems(page: Page) {
  // Sin esto mediría el contraste de un aviso a medio aparecer.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((n) => n.html) }))).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/register');
  // La app ya arrancó: otra navegación de la prueba no se cruza con la suya.
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
});

test('HU-CUE-001 · Accesibilidad: axe sin fallas, también con errores', async ({ page }) => {
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  await expectNoAxeProblems(page);

  await accept(page);
  await submitButton(page).click();
  await expect(page.getByRole('region', { name: 'Revisa estos datos' })).toBeFocused();
  await expectNoAxeProblems(page);

  await mockApiError(page, 500, 'internal_error');
  await fillForm(page);
  await submitButton(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expectNoAxeProblems(page);
});

test('HU-CUE-001 · Accesibilidad: etiquetas, autocompletado y errores anunciados', async ({
  page,
}) => {
  for (const [label, autocomplete] of [
    ['Nombres', 'given-name'],
    ['Apellidos', 'family-name'],
    ['Correo', 'email'],
    ['Contraseña', 'new-password'],
  ] as const) {
    await expect(page.locator('label', { hasText: new RegExp(`^${label}$`) })).toBeVisible();
    await expect(field(page, label)).toHaveAttribute('autocomplete', autocomplete);
  }
  await field(page, 'Nombres').fill('Ana2');
  await field(page, 'Correo').focus();
  await expect(page.locator('#firstNames-error')).toHaveAttribute('aria-live', 'polite');
  await expect(field(page, 'Nombres')).toHaveAttribute('aria-invalid', 'true');
  await expect(field(page, 'Nombres')).toHaveAccessibleDescription(
    'El nombre no puede llevar números. Quita el 2',
  );
});

test('HU-CUE-001 · Accesibilidad: todo el formulario con el teclado, en orden', async ({
  page,
  browserName,
}) => {
  // Safari solo pasa por los enlaces con Option + Tab.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const next = () => page.keyboard.press(tab);
  const type = async (label: string, text: string) => {
    await next();
    await expect(field(page, label)).toBeFocused();
    await page.keyboard.type(text);
  };
  await page.getByRole('link', { name: 'Inicia sesión' }).focus();
  await type('Nombres', 'Ana María');
  await type('Apellidos', 'Pérez Rojas');
  await type('Correo', 'ana@correo.com');
  await type('Contraseña', 'luna verde de enero');
  await next();
  await expect(page.getByRole('button', { name: 'Mostrar contraseña' })).toBeFocused();
  await next();
  await page.keyboard.press('Space');
  await expect(page.getByRole('radio', { name: 'Soy mayor de 18 años' })).toBeChecked();
  await next();
  await expect(acceptLegal(page)).toBeFocused();
  await page.keyboard.press('Space');
  await next();
  await expect(page.getByRole('link', { name: /Términos/ })).toBeFocused();
  await next();
  await expect(page.getByRole('link', { name: /Política/ })).toBeFocused();
  await next();
  await expect(page.getByRole('checkbox', { name: 'Mantener sesión iniciada' })).toBeFocused();
  await next();
  await expect(submitButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/');
});

/** Alto que responde al toque: en una casilla, el de su fila. */
function shortTargets() {
  const controls = document.querySelectorAll<HTMLElement>('a, button, input, select');
  return Array.from(controls, (control) => {
    const isChoice = control.matches('[type=checkbox], [type=radio]');
    const target = isChoice ? control.closest('label') : control;
    return { html: control.outerHTML.slice(0, 80), height: target?.offsetHeight ?? 0 };
  }).filter(({ height }) => height < 44);
}

const fitsWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('El elemento no se ve.');
  return box;
}

test('HU-CUE-001 · Diseño en el teléfono', async ({ page }) => {
  expect(await fitsWidth(page)).toBe(true);
  expect(await page.evaluate(shortTargets)).toEqual([]);

  await accept(page);
  await submitButton(page).click();
  await expect(page.getByRole('region', { name: 'Revisa estos datos' })).toBeVisible();
  expect(await fitsWidth(page)).toBe(true);
  expect(await page.evaluate(shortTargets)).toEqual([]);

  // Letra de celular (RNF-UI-001, regla 4); lo que se escribe va a 16 px para que el iPhone no acerque.
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-size', '24px');
  await expect(page.locator('body')).toHaveCSS('font-size', '14px');
  for (const control of await page
    .locator('input[type=text], input[type=email], input[type=password], select')
    .all()) {
    await expect(control).toHaveCSS('font-size', '16px');
  }
  await expect(page.locator('main button[type=submit]')).toHaveCount(1);
  const [names, lastNames] = [field(page, 'Nombres'), field(page, 'Apellidos')];
  expect((await boxOf(lastNames)).y).toBeGreaterThan((await boxOf(names)).y);
  await expect(page.getByRole('complementary', { name: 'Katinails' })).toBeHidden();
});

for (const [width, height, zones, titleSize, bodySize] of [
  [820, 1180, 1, '28px', '15px'],
  [1180, 820, 2, '30px', '16px'],
  [1440, 900, 2, '30px', '16px'],
] as const) {
  test(`HU-CUE-001 · Diseño en tablet y PC: ${String(width)} × ${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    expect(await fitsWidth(page)).toBe(true);
    expect(await page.evaluate(shortTargets)).toEqual([]);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-size', titleSize);
    await expect(page.locator('body')).toHaveCSS('font-size', bodySize);
    const names = await boxOf(field(page, 'Nombres'));
    const lastNames = await boxOf(field(page, 'Apellidos'));
    expect(lastNames.y).toBe(names.y);
    expect(lastNames.x).toBeGreaterThanOrEqual(names.x + names.width);
    for (const input of await page.locator('main input:not([type=radio], [type=checkbox])').all()) {
      expect((await boxOf(input)).width).toBeLessThanOrEqual(640);
    }

    const brand = page.getByRole('complementary', { name: 'Katinails' });
    if (zones === 1) {
      await expect(brand).toBeHidden();
    } else {
      const { x, width: brandWidth } = await boxOf(brand);
      expect(x).toBe(0);
      expect(names.x).toBeGreaterThan(brandWidth);
    }

    await accept(page);
    await submitButton(page).click();
    await expect(page.getByRole('region', { name: 'Revisa estos datos' })).toBeVisible();
    expect(await fitsWidth(page)).toBe(true);
    await expectNoAxeProblems(page);
  });
}

test('HU-CUE-001 · La cabecera y el final respetan la zona segura', async ({ page }) => {
  const top = async () => (await page.getByRole('banner').boundingBox())?.y;
  expect(await top()).toBe(0);
  // En el APK, Capacitor mide la muesca y la deja en estas variables.
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--safe-area-inset-top', '40px');
    document.documentElement.style.setProperty('--safe-area-inset-bottom', '24px');
  });
  expect(await top()).toBe(40);
  await expect(page.locator('body')).toHaveCSS('padding-bottom', '24px');
});
