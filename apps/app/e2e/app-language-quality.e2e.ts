import { boxOf, expectNoAxeProblems, outsideWidth, shortTargets } from './support/layout.ts';
import {
  chooseWithKeyboard,
  heading,
  mockSaveError,
  retryButton,
  saveNotice,
  selector,
} from './support/locale.ts';
import { expect, openRegister, storeSession, test } from './support/register.ts';

// cspell:words você

const TITLES = { es: '¿Cómo te llamas?', en: 'What’s your name?', pt: 'Como você se chama?' };
const LABELS = { es: 'Idioma', en: 'Language', pt: 'Idioma' };
const LOCALES = ['es', 'en', 'pt'] as const;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await storeSession(page);
});

test('HU-GEN-007 · Accesibilidad', async ({ page }) => {
  await openRegister(page);
  for (const [locale, key] of [
    ['en', 'ArrowDown'],
    ['pt', 'ArrowDown'],
    ['en', 'ArrowUp'],
    ['es', 'ArrowUp'],
  ] as const) {
    // Solo con el teclado, y el foco no se pierde.
    await chooseWithKeyboard(page, key);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(heading(page, TITLES[locale])).toBeVisible();
    await expect(selector(page)).toBeFocused();
    await expect(selector(page)).toHaveAccessibleName(LABELS[locale]);
    await expectNoAxeProblems(page);
  }
});

test('HU-GEN-007 · Diseño en el teléfono: cada opción mide 44 px', async ({ page }) => {
  await openRegister(page);
  expect((await boxOf(selector(page))).height).toBeGreaterThanOrEqual(44);
  await selector(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('option:focus')).toHaveCount(1);
  // En un navegador sin lista propia (iPhone) la dibuja el sistema: ahí cuenta el alto del selector.
  for (const option of await page.getByRole('option').all()) {
    const { x, width, height } = await boxOf(option);
    expect(height).toBeGreaterThanOrEqual(44);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(375);
  }
});

for (const [width, height] of [
  [375, 667],
  [820, 1180],
  [1440, 900],
] as const) {
  test(`HU-GEN-007 · Diseño en los tres idiomas, también con el aviso, a ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await mockSaveError(page, 500, 'internal_error');
    await openRegister(page);
    await selector(page).selectOption('pt');
    for (const locale of LOCALES) {
      await selector(page).selectOption(locale);
      await expect(heading(page, TITLES[locale])).toBeVisible();
      await expect(retryButton(page)).toBeVisible();
      expect(await outsideWidth(page)).toEqual([]);
      // Ningún texto queda recortado dentro de su caja.
      const cut = await page.evaluate(() =>
        Array.from(document.querySelectorAll('h1, p, a, button, label, .language'))
          .filter((element) => element.scrollWidth > element.clientWidth + 1)
          .filter((element) => getComputedStyle(element).display !== 'inline')
          .filter((element) => element.clientWidth > 1)
          .map((element) => element.outerHTML.slice(0, 80)),
      );
      expect(cut).toEqual([]);
      const extra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(extra).toBe(0);
      expect(await page.evaluate(shortTargets)).toEqual([]);
      // El aviso empuja la pregunta: no la tapa.
      const notice = await boxOf(saveNotice(page));
      expect(notice.x).toBeGreaterThanOrEqual(16);
      expect(notice.x + notice.width).toBeLessThanOrEqual(width - 16);
      const title = await boxOf(heading(page, TITLES[locale]));
      expect(title.y).toBeGreaterThanOrEqual(notice.y + notice.height);
      await expectNoAxeProblems(page);
    }
  });
}
