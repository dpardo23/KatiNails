import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import {
  accept,
  acceptLegal,
  continueEmpty,
  expect,
  field,
  fillPassword,
  mockApiError,
  nextButton,
  openRegister,
  question,
  reachEmail,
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
  await openRegister(page);
});

/** Recorre las cuatro preguntas, y en cada una revisa la pantalla vacía y con errores. */
async function eachScreen(page: Page, review: () => Promise<void>) {
  await review();
  await field(page, 'Nombres').fill('Ana2');
  await nextButton(page).click();
  await expect(page.locator('#firstNames-error')).toContainText('Quita el 2');
  await review();
  await reachEmail(page);
  await expect(question(page, '¿Cuál es tu correo?')).toBeVisible();
  await continueEmpty(page, '#email-error');
  await review();
  await field(page, 'Correo').fill('ana@correo.com');
  await nextButton(page).click();
  await expect(question(page, 'Crea tu contraseña')).toBeVisible();
  await continueEmpty(page, '#password-error');
  await review();
  await fillPassword(page);
  await nextButton(page).click();
  await expect(question(page, 'Último paso')).toBeVisible();
  await review();
  await accept(page);
  await submitButton(page).click();
  await expect(page.locator('#ageDeclaration-error')).not.toBeEmpty();
  await review();
}

test('HU-CUE-001 · Accesibilidad: axe sin fallas, también con errores', async ({ page }) => {
  await eachScreen(page, () => expectNoAxeProblems(page));
  await mockApiError(page, 500, 'internal_error');
  await page.getByRole('radio').first().check();
  await submitButton(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expectNoAxeProblems(page);
});

test('HU-CUE-001 · Accesibilidad: etiquetas, autocompletado y errores anunciados', async ({
  page,
}) => {
  const expectField = async (label: string, autocomplete: string) => {
    // La etiqueta flotante se ve con el campo vacío y también con algo escrito.
    const tag = page.locator('label').filter({ hasText: label });
    await expect(tag).toBeVisible();
    await field(page, label).fill('x');
    await expect(tag).toBeVisible();
    await expect(field(page, label)).toHaveAttribute('autocomplete', autocomplete);
  };
  await expectField('Nombres', 'given-name');
  await expectField('Apellidos', 'family-name');
  await field(page, 'Nombres').fill('Ana2');
  await field(page, 'Apellidos').focus();
  await expect(page.locator('#firstNames-error')).toHaveAttribute('aria-live', 'polite');
  await expect(field(page, 'Nombres')).toHaveAttribute('aria-invalid', 'true');
  await expect(field(page, 'Nombres')).toHaveAccessibleDescription(
    'El nombre no puede llevar números. Quita el 2',
  );
  await reachEmail(page);
  await expect(page.getByRole('form', { name: '¿Cuál es tu correo?' })).toBeVisible();
  await expectField('Correo', 'email');
  await field(page, 'Correo').fill('ana@correo.com');
  await nextButton(page).click();
  await expectField('Contraseña', 'new-password');
  await expect(page.locator('input[autocomplete=username]')).toHaveValue('ana@correo.com');
});

test('HU-CUE-001 · Accesibilidad: todo el registro con el teclado, en orden', async ({
  page,
  browserName,
}) => {
  // Safari solo pasa por los enlaces con Option + Tab.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const next = () => page.keyboard.press(tab);
  const type = async (label: string, text: string) => {
    await expect(field(page, label)).toBeFocused();
    await page.keyboard.type(text);
  };
  await field(page, 'Nombres').focus();
  await type('Nombres', 'Ana María');
  await next();
  await type('Apellidos', 'Pérez Rojas');
  await next();
  await expect(nextButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await type('Correo', 'ana@correo.com');
  await page.keyboard.press('Enter');
  await type('Contraseña', 'luna verde de enero');
  await next();
  await expect(page.getByRole('button', { name: 'Mostrar contraseña' })).toBeFocused();
  await next();
  await expect(page.getByRole('button', { name: 'Atrás' })).toBeFocused();
  await next();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('radio').first()).toBeFocused();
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
  await expect(page.getByRole('button', { name: 'Atrás' })).toBeFocused();
  await next();
  await expect(submitButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/');
});

/** Alto que responde al toque: en una casilla, el de su fila. */
function shortTargets() {
  const controls = document.querySelectorAll<HTMLElement>('a, button, input:not([hidden]), select');
  return Array.from(controls, (control) => {
    const isChoice = control.matches('[type=checkbox], [type=radio]');
    const target = isChoice ? control.closest('label') : control;
    return { html: control.outerHTML.slice(0, 80), height: target?.offsetHeight ?? 0 };
  }).filter(({ height }) => height < 44);
}

/** Lo que se sale por un lado. El recorte de la página lo escondería del ancho total. */
const outsideWidth = (page: Page) =>
  page.evaluate(() => {
    const content = document.querySelectorAll('header *, form :is(h1, p, a, label, input, button)');
    return Array.from(content)
      .filter((element) => {
        const { left, right, width } = element.getBoundingClientRect();
        return width > 1 && (left < -1 || right > window.innerWidth + 1);
      })
      .map((element) => element.outerHTML.slice(0, 80));
  });

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('El elemento no se ve.');
  return box;
}

/** Tamaños de letra de todo texto que se ve, en rem. */
function textSizes() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const sizes = new Set<number>();
  while (texts.nextNode()) {
    const parent = texts.currentNode.parentElement;
    if (!texts.currentNode.nodeValue?.trim() || !parent?.checkVisibility()) continue;
    sizes.add(parseFloat(getComputedStyle(parent).fontSize) / rem);
  }
  return [...sizes];
}

async function expectGoodLayout(page: Page) {
  // El logotipo a 20 px, el título, y el resto a 16 o 14.
  const title = page.getByRole('heading', { level: 1 });
  const titleSize = await title.evaluate(
    (heading) =>
      parseFloat(getComputedStyle(heading).fontSize) /
      parseFloat(getComputedStyle(document.documentElement).fontSize),
  );
  const allowed = [titleSize, 1.25, 1, 0.875];
  expect((await page.evaluate(textSizes)).filter((size) => !allowed.includes(size))).toEqual([]);
  await expect.poll(() => outsideWidth(page)).toEqual([]);
  expect(await page.evaluate(shortTargets)).toEqual([]);
  // Lo que se escribe va a 16 px para que el iPhone no acerque.
  for (const control of await page
    .locator('main input:not([type=radio], [type=checkbox], [hidden]), select')
    .all()) {
    const size = await control.evaluate((input) => parseFloat(getComputedStyle(input).fontSize));
    expect(size).toBeGreaterThanOrEqual(16);
    expect((await boxOf(control)).width).toBeLessThanOrEqual(640);
  }
  await expect(page.locator('main button[type=submit]')).toHaveCount(1);
}

test('HU-CUE-001 · Diseño en el teléfono', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-size', '24px');
  await expect(page.locator('body')).toHaveCSS('font-size', '14px');
  const [names, lastNames] = [field(page, 'Nombres'), field(page, 'Apellidos')];
  expect((await boxOf(lastNames)).y).toBeGreaterThan((await boxOf(names)).y);
  await expect(page.getByRole('complementary', { name: 'Katinails' })).toBeHidden();
  await eachScreen(page, () => expectGoodLayout(page));
});

for (const [width, height, zones, titleSize, bodySize] of [
  [820, 1180, 1, '28px', '16px'],
  [1180, 820, 2, '40px', '16px'],
  [1440, 900, 2, '40px', '16px'],
  [2560, 1300, 2, '50px', '20px'],
] as const) {
  test(`HU-CUE-001 · Diseño en tablet y PC: ${String(width)} × ${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const title = page.getByRole('heading', { level: 1 });
    await expect(title).toHaveCSS('font-size', titleSize);
    await expect(page.locator('body')).toHaveCSS('font-size', bodySize);
    const names = await boxOf(field(page, 'Nombres'));
    const lastNames = await boxOf(field(page, 'Apellidos'));
    expect(lastNames.y).toBeCloseTo(names.y, 0);
    expect(lastNames.x).toBeGreaterThanOrEqual(names.x + names.width);

    const brand = await boxOf(page.getByRole('complementary', { name: 'Katinails' }));
    expect(brand.x).toBe(0);
    const form = await boxOf(page.locator('form'));
    if (zones === 1) {
      expect(brand.width).toBe(width);
      expect(form.y).toBeGreaterThan(brand.y + brand.height);
    } else {
      // Mitad y mitad, con el formulario centrado en la suya.
      expect(brand.y).toBe(0);
      expect(brand.width).toBe(width / 2);
      expect(brand.height).toBe(height);
      const rem = await page.locator('html').evaluate((html) => getComputedStyle(html).fontSize);
      expect(form.x + form.width / 2).toBeCloseTo(width * 0.75, 0);
      expect(form.y).toBeCloseTo(Math.max(96, (height - 37 * parseFloat(rem)) / 2), 0);
    }

    // El título no salta de una pregunta a otra.
    const { y } = await boxOf(title);
    await eachScreen(page, () => expectGoodLayout(page));
    await page.getByRole('radio').first().check();
    expect(Math.abs((await boxOf(title)).y - y)).toBeLessThanOrEqual(1);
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
