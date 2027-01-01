import type { Page } from '@playwright/test';
import {
  adult,
  alertOf,
  country,
  mockNewAccount,
  mockOnboardingError,
  mockProfileCreated,
  openOnboarding,
  signInWithGoogle,
  startButton,
  welcome,
} from './support/google-onboarding.ts';
import {
  boxOf,
  doubleText,
  expectNoAxeProblems,
  extraWidth,
  outsideWidth,
  settled,
  shortTargets,
  textSizes,
} from './support/layout.ts';
import { heading, selector } from './support/locale.ts';
import { acceptLegal, expect, field, test } from './support/register.ts';
import { DESIGN } from './support/session.ts';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

/** Cada estado que se ve: con el aviso, con errores en los campos y con un error del servidor. */
async function eachState(page: Page, review: () => Promise<void>) {
  await openOnboarding(page, { isRestarted: true });
  await review();
  await field(page, 'Nombres').fill('');
  await field(page, 'Celular').fill('7123');
  await acceptLegal(page).check();
  await startButton(page).click();
  await expect(field(page, 'Nombres')).toBeFocused();
  await review();
  await field(page, 'Nombres').fill('Ana');
  await field(page, 'Celular').fill('71234567');
  await adult(page).check();
  await mockOnboardingError(page, 409, 'phone_taken');
  await startButton(page).click();
  await expect(page.locator('#phoneNumber-error')).toContainText('WhatsApp');
  await review();
  await field(page, 'Celular').fill('');
  await mockOnboardingError(page, 409, 'email_taken');
  await startButton(page).click();
  await expect(alertOf(page)).toBeVisible();
  await review();
}

test('HU-CUE-020 · Accesibilidad: axe sin fallas en cada estado', async ({ page }) => {
  await eachState(page, () => expectNoAxeProblems(page));
});

test('HU-CUE-020 · Accesibilidad: etiquetas visibles y "autocomplete"', async ({ page }) => {
  await openOnboarding(page);
  for (const [label, autocomplete] of [
    ['Nombres', 'given-name'],
    ['Apellidos', 'family-name'],
    ['Celular', 'tel-national'],
  ] as const) {
    await expect(page.getByText(label, { exact: true })).toBeVisible();
    await expect(field(page, label)).toHaveAttribute('autocomplete', autocomplete);
  }
  // Los errores se anuncian: su lugar está desde el principio y habla con el lector.
  for (const name of ['firstNames', 'lastNames', 'phoneNumber', 'ageDeclaration', 'acceptLegal']) {
    await expect(page.locator(`#${name}-error`)).toHaveAttribute('aria-live', 'polite');
  }
  await field(page, 'Nombres').fill('Ana3');
  await field(page, 'Apellidos').focus();
  await expect(field(page, 'Nombres')).toHaveAccessibleDescription(
    'El nombre no puede llevar números. Quita el 3',
  );
});

test('HU-CUE-020 · Accesibilidad: se completa solo con el teclado', async ({
  page,
  browserName,
}) => {
  // Safari llega a los enlaces y los botones con Alt y Tab.
  const next = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await mockProfileCreated(page);
  await openOnboarding(page);
  await expect(welcome(page)).toBeFocused();
  for (const control of [field(page, 'Nombres'), field(page, 'Apellidos'), country(page)]) {
    await page.keyboard.press(next);
    await expect(control).toBeFocused();
  }
  await page.keyboard.press(next);
  await expect(field(page, 'Celular')).toBeFocused();
  await page.keyboard.type('71234567');
  await page.keyboard.press(next);
  await expect(adult(page)).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press(next);
  await expect(acceptLegal(page)).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press(next);
  await expect(page.getByRole('link', { name: 'Términos y condiciones' })).toBeFocused();
  await page.keyboard.press(next);
  await page.keyboard.press(next);
  await expect(startButton(page)).toBeFocused();
  await page.keyboard.press(next);
  await expect(page.getByRole('button', { name: 'Usar otra cuenta' })).toBeFocused();
  await startButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(DESIGN);
});

async function expectGoodLayout(page: Page) {
  await settled(page);
  expect(await outsideWidth(page)).toEqual([]);
  expect(await extraWidth(page)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(shortTargets)).toEqual([]);
  // Ningún texto se sale de su caja.
  const cut = await page.evaluate(() =>
    Array.from(document.querySelectorAll('main :is(h1, p, a, label, legend, button)'))
      .filter((element) => element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 1)
      .map((element) => element.outerHTML.slice(0, 80)),
  );
  expect(cut).toEqual([]);
  // La etiqueta flotante es absoluta: se mide contra su campo.
  const label = await boxOf(page.locator('label[for=phoneNumber]'));
  const input = await boxOf(page.locator('#phoneNumber'));
  expect(label.x + label.width).toBeLessThanOrEqual(input.x + input.width);
}

for (const [width, height] of [
  [375, 667],
  [820, 1180],
  [1180, 820],
  [1440, 900],
] as const) {
  test(`HU-CUE-020 · Diseño en ${String(width)} × ${String(height)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await eachState(page, async () => {
      await expectGoodLayout(page);
      const title = page.getByRole('heading', { level: 1 });
      const titleSize = await title.evaluate(
        (element) => parseFloat(getComputedStyle(element).fontSize) / 16,
      );
      const allowed = [titleSize, 1, 0.875];
      expect((await page.evaluate(textSizes)).filter((rem) => !allowed.includes(rem))).toEqual([]);
      // Menos de 16 px y el iPhone acerca la pantalla al tocar el campo.
      for (const control of await page
        .locator('form :is(input[type=text], input[type=tel], select)')
        .all()) {
        await expect(control).toHaveCSS('font-size', '16px');
      }
    });
    const [first, last] = [
      await boxOf(field(page, 'Nombres')),
      await boxOf(field(page, 'Apellidos')),
    ];
    // Una columna en el celular; en tablet y PC, los nombres van uno al lado del otro.
    if (width === 375) expect(last.y).toBeGreaterThan(first.y + first.height);
    else expect(last.y).toBe(first.y);
  });
}

for (const [width, isDouble] of [
  [375, true],
  [360, true],
  [320, false],
] as const) {
  const size = `${String(width)} px con letra ${isDouble ? 'al 200 %' : 'normal'}`;
  test(`HU-CUE-020 · Cabe a ${size} en los tres idiomas`, async ({ page }) => {
    await page.setViewportSize({ width, height: 667 });
    await openOnboarding(page, { isRestarted: true });
    if (isDouble) await doubleText(page);
    for (const locale of ['es', 'en', 'pt'] as const) {
      await selector(page).selectOption(locale);
      await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${locale}`));
      await expectGoodLayout(page);
    }
  });
}

test('HU-CUE-020 · Un nombre muy largo cabe', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  await openOnboarding(page, { names: { given_name: 'Alejandra'.repeat(7) } });
  await expectGoodLayout(page);
});

test('HU-CUE-020 · La lista de países es la que se ve', async ({ page }) => {
  await openOnboarding(page);
  await expect(country(page).locator('option')).toHaveCount(12);
  await country(page).selectOption('BR');
  await expect(page.getByText('+55', { exact: true })).toBeVisible();
  const box = await boxOf(page.locator('.country'));
  const list = await boxOf(country(page));
  expect(list.width).toBeCloseTo(box.width, -1);
  expect(Math.abs(box.height - (await boxOf(field(page, 'Celular'))).height)).toBeLessThanOrEqual(
    1,
  );
});

test.describe('HU-CUE-020 · Idiomas', () => {
  test.use({ locale: 'en-US' });

  test('HU-CUE-020 · con un navegador en inglés aparece en inglés', async ({ page }) => {
    await mockNewAccount(page);
    await page.goto('/login');
    await signInWithGoogle(page);
    await expect(heading(page, 'Welcome, Ana')).toBeVisible();
    await expect(page.getByText('You need it to book. You can add it later')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
    await expect(page.getByLabel('Country', { exact: true }).locator('option').nth(2)).toHaveText(
      '+55 Brazil',
    );
  });
});
