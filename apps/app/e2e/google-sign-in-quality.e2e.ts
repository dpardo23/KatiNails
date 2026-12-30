// cspell:ignore sessão
import type { Page } from '@playwright/test';
import {
  chooseAccount,
  expectGoogleReady,
  googleButton,
  googleCalls,
  googleSlot,
  mockGoogleError,
} from './support/google.ts';
import {
  boxOf,
  doubleText,
  expectNoAxeProblems,
  extraWidth,
  outsideWidth,
  settled,
} from './support/layout.ts';
import { loginButton, openLogin } from './support/login.ts';
import { expect, nextButton, openRegister, REQUEST_ID, test } from './support/register.ts';

const frame = (page: Page) => googleSlot(page).locator('iframe');

test('HU-CUE-005 · Botón oficial', async ({ page }) => {
  await openLogin(page);
  await expectGoogleReady(page);
  await expect(googleButton(page)).toHaveText('Continuar con Google');
  const { drawn } = await googleCalls(page);
  expect(drawn).toEqual([
    {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      shape: 'pill',
      text: 'continue_with',
      logo_alignment: 'center',
      width: 285,
      locale: 'es',
    },
  ]);
  // Agrandado parejo: conserva la proporción del original, de 285 × 40 más lo que ocupa el foco.
  const { width, height } = await boxOf(frame(page));
  expect(width / height).toBeCloseTo((285 + 20) / 44, 2);
});

for (const [name, open, main] of [
  ['/login', openLogin, loginButton],
  ['/register', openRegister, nextButton],
] as const) {
  test(`HU-CUE-005 · Botón igual de visible: ${name}`, async ({ page }) => {
    for (const [width, height] of [
      [320, 640],
      [375, 667],
      [768, 1024],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await open(page);
      await expectGoogleReady(page);
      await settled(page);
      const official = await boxOf(googleButton(page));
      const primary = await boxOf(main(page));
      expect(official.width).toBeGreaterThanOrEqual(primary.width - 0.1);
      expect(official.height).toBeGreaterThanOrEqual(primary.height - 0.1);
      expect(official.height).toBeLessThan(primary.height + 1);
      expect(official.x).toBeCloseTo(primary.x, 0);
      expect(official.y).toBeGreaterThan(primary.y + primary.height);
      // El marco, que guarda lugar para el foco, tampoco se sale.
      const outer = await boxOf(frame(page));
      expect(outer.x).toBeGreaterThanOrEqual(0);
      expect(outer.x + outer.width).toBeLessThanOrEqual(width);
      expect(await extraWidth(page)).toBeLessThanOrEqual(0);
    }
  });

  test(`HU-CUE-005 · con la letra al doble, el botón de ${name} entra sin deformarse`, async ({
    page,
  }) => {
    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      await doubleText(page);
      await expectGoogleReady(page);
      await settled(page);
      expect(await outsideWidth(page)).toEqual([]);
      const official = await boxOf(googleButton(page));
      const slot = await boxOf(googleSlot(page));
      expect(official.width).toBeCloseTo(slot.width, 0);
      expect(Math.abs(official.height - slot.height)).toBeLessThan(1);
      const drawn = (await googleCalls(page)).drawn.at(-1)?.['width'] as number;
      // Más angosto, el texto en portugués no entra.
      expect(drawn).toBeGreaterThanOrEqual(218);
      expect(official.width / official.height).toBeCloseTo(drawn / 40, 1);
    }
  });
}

test('HU-CUE-005 · Accesibilidad', async ({ page, browserName }) => {
  await openLogin(page);
  await expectGoogleReady(page);
  await expectNoAxeProblems(page);
  await expect(googleButton(page)).toHaveAccessibleName('Continuar con Google');
  await loginButton(page).focus();
  // Safari solo pasa por todos los controles con Option + Tab.
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(googleButton(page)).toBeFocused();
  await mockGoogleError(page, 422, 'google_email_unverified');
  await chooseAccount(page);
  // `alert` se anuncia al aparecer.
  await expect(page.getByRole('alert')).toBeFocused();
  await expectNoAxeProblems(page);
  await openRegister(page);
  await expectGoogleReady(page);
  await expectNoAxeProblems(page);
});

for (const [locale, text, failed] of [
  ['en-US', 'Continue with Google', 'We couldn’t sign you in with Google. Try again. Code:'],
  [
    'pt-BR',
    'Continuar com o Google',
    'Não conseguimos iniciar sua sessão com o Google. Tente de novo. Código:',
  ],
] as const) {
  test.describe('HU-CUE-005 · Idiomas', () => {
    test.use({ locale });

    test(`HU-CUE-005 · Idiomas: ${locale}`, async ({ page }) => {
      await mockGoogleError(page, 500, 'internal_error');
      await page.goto('/login');
      await expectGoogleReady(page);
      await expect(googleButton(page)).toHaveText(text);
      await chooseAccount(page);
      await expect(page.getByRole('alert')).toHaveText(`${failed} ${REQUEST_ID}`);
    });
  });
}
