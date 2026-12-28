import type { Page } from '@playwright/test';
import {
  doubleText,
  extraWidth,
  eyeGap,
  outsideWidth,
  settled,
  shortTargets,
} from './support/layout.ts';
import { NAMES, selector } from './support/locale.ts';
import { openLogin } from './support/login.ts';
import { expect, field, openRegister, question, reachPassword, test } from './support/register.ts';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function expectEyeApart(page: Page) {
  await settled(page);
  expect(await eyeGap(page)).toBeGreaterThan(0);
}

async function expectFits(page: Page) {
  await settled(page);
  expect(await extraWidth(page)).toBeLessThanOrEqual(0);
  expect(await outsideWidth(page)).toEqual([]);
  expect(await page.evaluate(shortTargets)).toEqual([]);
}

for (const [width, isDouble] of [
  [392, true],
  [360, true],
  [320, false],
] as const) {
  const size = `${String(width)} px con letra ${isDouble ? 'al 200 %' : 'normal'}`;

  test(`HU-CUE-003 · /login cabe a ${size} en los tres idiomas`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openLogin(page);
    if (isDouble) await doubleText(page);
    for (const locale of ['es', 'en', 'pt'] as const) {
      await selector(page).selectOption(locale);
      await expect(page.getByRole('banner').locator('span')).toHaveText(NAMES[locale]);
      await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${locale}`));
      await expectFits(page);
      // Vacío y sin foco: la etiqueta está en su tamaño completo.
      await expect(page.locator('#password')).not.toBeFocused();
      await expectEyeApart(page);
    }
  });

  test(`HU-CUE-003 · /register cabe a ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openRegister(page);
    if (isDouble) await doubleText(page);
    await expectFits(page);
    await reachPassword(page);
    await expect(question(page, 'Crea tu contraseña')).toBeVisible();
    await expect(field(page, 'Contraseña')).toBeFocused();
    await expectEyeApart(page);
    await field(page, 'Contraseña').blur();
    await expectEyeApart(page);
    await expectFits(page);
  });
}

test('HU-CUE-003 · Un correo de 30 letras se ve entero en el celular', async ({ page }) => {
  await openLogin(page);
  const email = field(page, 'Correo');
  await email.fill('maria.fernandez@universidad.bo');
  expect(await email.evaluate((input) => input.scrollWidth - input.clientWidth)).toBe(0);
  // El ojo conserva su lugar.
  await expect(field(page, 'Contraseña')).toHaveCSS('padding-right', '44px');
});
