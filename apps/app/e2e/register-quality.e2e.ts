import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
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
    ['Apellido paterno', 'family-name'],
    ['Correo', 'email'],
    ['Celular', 'tel-national'],
    ['Contraseña', 'new-password'],
    ['Repite la contraseña', 'new-password'],
  ] as const) {
    await expect(page.locator('label', { hasText: new RegExp(`^${label}$`) })).toBeVisible();
    await expect(field(page, label)).toHaveAttribute('autocomplete', autocomplete);
  }
  await field(page, 'Nombres').fill('Ana2');
  await field(page, 'Correo').focus();
  await expect(page.locator('#firstNames-error')).toHaveAttribute('aria-live', 'polite');
  await expect(field(page, 'Nombres')).toHaveAttribute('aria-invalid', 'true');
  await expect(field(page, 'Nombres')).toHaveAccessibleDescription('Solo letras y espacios');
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
  await type('Apellido paterno', 'Pérez');
  await type('Apellido materno', 'Rojas');
  await next();
  await expect(field(page, 'País')).toBeFocused();
  await type('Celular', '71234567');
  await type('Correo', 'ana@correo.com');
  await type('Contraseña', 'luna verde de enero');
  await next();
  await expect(page.getByRole('button', { name: 'Mostrar contraseña' })).toBeFocused();
  await type('Repite la contraseña', 'luna verde de enero');
  await next();
  await page.keyboard.press('Space');
  await expect(page.getByRole('radio', { name: 'Soy mayor de 18 años' })).toBeChecked();
  for (const name of [/fotos/, /promociones/, /alergias/]) {
    await next();
    await expect(page.getByRole('checkbox', { name })).toBeFocused();
  }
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

test('HU-CUE-001 · Diseño en el teléfono', async ({ page }) => {
  const isOneColumn = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(await isOneColumn()).toBe(true);
  expect(await page.evaluate(shortTargets)).toEqual([]);

  await accept(page);
  await submitButton(page).click();
  await expect(page.getByRole('region', { name: 'Revisa estos datos' })).toBeVisible();
  expect(await isOneColumn()).toBe(true);
  expect(await page.evaluate(shortTargets)).toEqual([]);

  await expect(page.locator('body')).toHaveCSS('font-size', '16px');
  for (const control of await page.locator('input[type=text], input[type=tel], select').all()) {
    await expect(control).toHaveCSS('font-size', '16px');
  }
  await expect(page.locator('main button[type=submit]')).toHaveCount(1);
});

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
