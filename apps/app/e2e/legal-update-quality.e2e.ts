// Textos en inglés y portugués. cspell:ignore Atualizamos nossos Termos vigor
import type { Page } from '@playwright/test';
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
import {
  acceptTerms,
  DESIGN,
  later,
  mockAccepted,
  mockAcceptError,
  openLegalUpdate,
  PENDING,
  PRIVACY,
  submit,
  TERMS,
  termsTitle,
} from './support/legal-update.ts';
import { heading, selector } from './support/locale.ts';
import { expect, hold, mockApi, storeSession, test } from './support/register.ts';

const manyChanges = Array.from(
  { length: 20 },
  (_, index) =>
    `Cambio ${String(index + 1)}, con un texto que ocupa más de un renglón en el celular`,
);
const LONG_TERMS = { ...TERMS, summary: { ...TERMS.summary, es: manyChanges } };

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

/** Cada estado que se ve: listo, con un error y con dos documentos. */
async function eachState(page: Page, review: () => Promise<void>) {
  await openLegalUpdate(page);
  await review();
  await acceptTerms(page).check();
  await mockAcceptError(page, 500, 'internal_error');
  await submit(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await review();
  await openLegalUpdate(page, [TERMS, PRIVACY]);
  await review();
}

test('HU-CUE-008 · Accesibilidad: axe sin fallas en cada estado', async ({ page }) => {
  await eachState(page, () => expectNoAxeProblems(page));
  await mockApi(page, 500, {}, PENDING);
  await page.reload();
  await expect(page.getByRole('alert')).toBeVisible();
  await expectNoAxeProblems(page);
  const release = await hold(page, PENDING);
  await page.reload();
  await expect(submit(page)).toBeDisabled();
  await expectNoAxeProblems(page);
  release();
});

test('HU-CUE-008 · El velo del botón fijo no tapa el aviso de la lectura', async ({ page }) => {
  await openLegalUpdate(page);
  await mockApi(page, 500, {}, PENDING);
  await page.reload();
  const alert = await boxOf(page.getByRole('alert'));
  const action = await boxOf(page.locator('.sticky-action'));
  expect(action.y - (alert.y + alert.height)).toBeGreaterThanOrEqual(10);
});

test('HU-CUE-008 · Accesibilidad: se acepta solo con el teclado', async ({ page, browserName }) => {
  // Safari llega a los enlaces con Alt y Tab.
  const next = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await mockAccepted(page);
  await openLegalUpdate(page);
  await expect(termsTitle(page)).toBeFocused();
  await page.keyboard.press(next);
  await expect(page.getByRole('link', { name: 'Leer el documento completo' })).toBeFocused();
  await page.keyboard.press(next);
  await expect(acceptTerms(page)).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press(next);
  await expect(submit(page)).toBeFocused();
  await page.keyboard.press(next);
  await expect(later(page)).toBeFocused();
  await submit(page).focus();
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
    Array.from(document.querySelectorAll('main :is(h1, h2, h3, p, li, a, label, button)'))
      .filter((element) => element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 1)
      .map((element) => element.outerHTML.slice(0, 80)),
  );
  expect(cut).toEqual([]);
}

for (const [width, height] of [
  [375, 667],
  [820, 1180],
  [1180, 820],
  [1440, 900],
] as const) {
  test(`HU-CUE-008 · Diseño en el teléfono y en ${String(width)} × ${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await eachState(page, async () => {
      await expectGoodLayout(page);
      await expect(page.locator('.button-primary')).toHaveText(['Aceptar y seguir']);
      await expect(submit(page)).toBeInViewport({ ratio: 1 });
      const title = page.getByRole('heading', { level: 1 });
      const titleSize = await title.evaluate(
        (element) => parseFloat(getComputedStyle(element).fontSize) / 16,
      );
      const allowed = [titleSize, 1, 0.875];
      expect((await page.evaluate(textSizes)).filter((rem) => !allowed.includes(rem))).toEqual([]);
    });
  });
}

for (const isDouble of [false, true]) {
  const size = isDouble ? 'con letra al 200 %' : 'con letra normal';
  test(`HU-CUE-008 · Un resumen largo se desplaza sin esconder el botón, ${size}`, async ({
    page,
  }) => {
    await openLegalUpdate(page, [LONG_TERMS]);
    if (isDouble) await doubleText(page);
    await expectGoodLayout(page);
    await expect(submit(page)).toBeInViewport({ ratio: 1 });
    await expect(acceptTerms(page)).not.toBeInViewport();
    await page.mouse.move(180, 200);
    await page.evaluate(() => {
      window.scrollBy(0, 600);
    });
    await expect(submit(page)).toBeInViewport({ ratio: 1 });
    // Con el teclado, el botón fijo no tapa la casilla.
    await acceptTerms(page).focus();
    await expect(acceptTerms(page)).toBeInViewport({ ratio: 1 });
    const box = await boxOf(acceptTerms(page));
    expect(box.y + box.height).toBeLessThanOrEqual((await boxOf(submit(page))).y);
    await acceptTerms(page).check();
    await expect(submit(page)).toBeEnabled();
    // Al final, "Ahora no" se ve debajo del botón.
    await later(page).scrollIntoViewIfNeeded();
    await expect(later(page)).toBeInViewport({ ratio: 1 });
  });
}

for (const [width, isDouble] of [
  [375, true],
  [360, true],
  [320, false],
] as const) {
  const size = `${String(width)} px con letra ${isDouble ? 'al 200 %' : 'normal'}`;
  test(`HU-CUE-008 · Cabe a ${size} en los tres idiomas`, async ({ page }) => {
    await page.setViewportSize({ width, height: 667 });
    await openLegalUpdate(page, [TERMS, PRIVACY]);
    if (isDouble) await doubleText(page);
    for (const locale of ['es', 'en', 'pt'] as const) {
      await selector(page).selectOption(locale);
      await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${locale}`));
      await expectGoodLayout(page);
    }
  });
}

test('HU-CUE-008 · El botón fijo respeta la zona segura', async ({ page }) => {
  await openLegalUpdate(page, [LONG_TERMS]);
  const before = await boxOf(submit(page));
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--safe-area-inset-bottom', '24px');
  });
  // Lo fijo cambia de lugar en el cuadro siguiente.
  await expect.poll(async () => (await boxOf(submit(page))).y).toBeCloseTo(before.y - 24, 0);
});

test.describe('HU-CUE-008 · Idiomas', () => {
  test.use({ accountLocale: 'en' });

  test('HU-CUE-008 · en inglés, y al elegir portugués', async ({ page }) => {
    await openLegalUpdate(page);
    await expect(heading(page, 'We updated our Terms')).toBeVisible();
    await expect(page.getByText('In effect since Jan 15, 2027', { exact: true })).toBeVisible();
    await expect(page.getByRole('listitem')).toHaveText(TERMS.summary.en);
    await expect(
      page.getByRole('checkbox', {
        name: 'I accept the new version of the Terms and Conditions',
      }),
    ).toBeVisible();
    await expect(page.getByRole('button')).toHaveText(['Accept and continue', 'Not now']);
    await selector(page).selectOption('pt');
    await expect(heading(page, 'Atualizamos nossos Termos')).toBeVisible();
    await expect(page.getByText('Em vigor desde 15 de jan. de 2027')).toBeVisible();
    await expect(page.getByRole('listitem')).toHaveText(TERMS.summary.pt);
  });
});

test('HU-CUE-008 · Un documento sin lista de cambios se puede aceptar igual', async ({ page }) => {
  await openLegalUpdate(page, [{ ...TERMS, summary: { es: [], en: [], pt: [] } }]);
  await expect(page.getByRole('heading', { name: 'Qué cambió' })).toHaveCount(0);
  await acceptTerms(page).check();
  await expect(submit(page)).toBeEnabled();
});

test('HU-CUE-008 · Mientras carga, un esqueleto y el título para el lector', async ({ page }) => {
  const release = await hold(page, PENDING);
  await storeSession(page);
  await page.goto('/legal-update');
  await expect(heading(page, 'Actualizamos nuestros documentos')).toBeAttached();
  await expect(page.locator('main [aria-hidden=true].mt-5')).toBeVisible();
  release();
});
