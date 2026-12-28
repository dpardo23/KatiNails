import type { Page } from '@playwright/test';
import {
  boxOf,
  expectNoAxeProblems,
  outsideWidth,
  shortTargets,
  textSizes,
} from './support/layout.ts';
import { expect, test } from './support/register.ts';
import {
  CODE,
  codeError,
  codeField,
  dialog,
  mockVerified,
  mockVerifyError,
  notice,
  openDialog,
  openSignedIn,
  success,
  verifyButton,
} from './support/verify-email.ts';

/** Fallo, y después éxito, revisando cada estado. */
async function eachState(page: Page, review: () => Promise<void>) {
  await expect(page.getByText('ana@correo.com')).toBeVisible();
  await review();
  await mockVerifyError(page, 422, 'code_invalid', { attemptsLeft: 4 });
  await codeField(page).pressSequentially('111111');
  await expect(codeError(page)).not.toBeEmpty();
  await review();
  await mockVerified(page);
  await codeField(page).pressSequentially(CODE);
  await expect(success(page)).toBeVisible();
  await review();
}

test('HU-CUE-002 · Accesibilidad: axe sin fallas en el aviso, el diálogo y la pantalla', async ({
  page,
}) => {
  // Desde el inicio: si no, axe puede medir el contraste con el aviso todavía apareciendo.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSignedIn(page);
  await expect(notice(page)).toBeVisible();
  await expectNoAxeProblems(page);
  await openDialog(page);
  await eachState(page, () => expectNoAxeProblems(page));
  await page.goto('/verify-email');
  await eachState(page, () => expectNoAxeProblems(page));
});

test('HU-CUE-002 · Accesibilidad: el diálogo atrapa el foco y se cierra con Escape', async ({
  page,
}) => {
  await openSignedIn(page);
  await openDialog(page);
  await expect(codeField(page)).toBeFocused();
  await expect(codeError(page)).toHaveAttribute('aria-live', 'polite');
  for (let press = 0; press < 8; press += 1) {
    await page.keyboard.press('Tab');
    // Fuera del diálogo solo puede ir a los controles del navegador.
    const isOutside = await page.evaluate(() => {
      const focused = document.activeElement;
      return focused !== document.body && !focused?.closest('dialog');
    });
    expect(isOutside).toBe(false);
  }
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Escribir el código' })).toBeFocused();
});

async function expectGoodLayout(page: Page) {
  await expect.poll(() => outsideWidth(page)).toEqual([]);
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extra).toBe(0);
  expect(await page.evaluate(shortTargets)).toEqual([]);
  await expect(page.locator('form .button-primary')).toHaveCount(1);
}

for (const [width, height] of [
  [375, 667],
  [820, 1180],
  [1180, 820],
  [1440, 900],
] as const) {
  const size = `${String(width)} × ${String(height)}`;

  test(`HU-CUE-002 · Diseño del diálogo a ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openSignedIn(page);
    await openDialog(page);
    await expect(verifyButton(page)).toBeVisible();
    await expect(codeField(page)).toHaveCSS('font-size', '16px');
    const field = await boxOf(page.getByTestId('code-box').first());
    await eachState(page, async () => {
      await expectGoodLayout(page);
      const { x, y, width: wide, height: tall } = await boxOf(page.getByRole('dialog'));
      expect(x).toBeGreaterThanOrEqual(16);
      expect(x + wide).toBeLessThanOrEqual(width - 16);
      expect(y + tall).toBeLessThanOrEqual(height);
      expect(wide).toBeLessThanOrEqual(448);
      // Todo cabe sin desplazar, y las casillas casi no se mueven entre estados.
      const scrolls = await page
        .getByRole('dialog')
        .evaluate((sheet) => sheet.scrollHeight > sheet.clientHeight);
      expect(scrolls).toBe(false);
      const now = await boxOf(page.getByTestId('code-box').first());
      expect(Math.abs(now.y - field.y)).toBeLessThanOrEqual(16);
    });
  });

  test(`HU-CUE-002 · Diseño de la pantalla del código a ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openSignedIn(page, '/verify-email');
    const brand = page.getByRole('complementary', { name: 'Katinails' });
    if (width < 768) await expect(brand).toBeHidden();
    else await expect(brand).toBeVisible();
    await eachState(page, async () => {
      await expectGoodLayout(page);
      const title = page.getByRole('heading', { level: 1 });
      const titleSize = await title.evaluate(
        (heading) => parseFloat(getComputedStyle(heading).fontSize) / 16,
      );
      const allowed = [titleSize, 1.25, 1, 0.875];
      expect((await page.evaluate(textSizes)).filter((rem) => !allowed.includes(rem))).toEqual([]);
    });
  });

  test(`HU-CUE-002 · El aviso fijo no tapa nada a ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openSignedIn(page, '/register');
    await expect(notice(page)).toBeVisible();
    await expectGoodLayout(page);
    const bottom = async () => {
      const { y, height: tall } = await boxOf(notice(page));
      return y + tall;
    };
    expect(await bottom()).toBeCloseTo(height, 0);
    // Al final de la página, lo último queda por encima del aviso.
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    const last = await boxOf(page.getByRole('link', { name: 'Inicia sesión' }));
    expect(last.y + last.height).toBeLessThanOrEqual((await boxOf(notice(page))).y);
    expect(await bottom()).toBeCloseTo(height, 0);
  });
}

test('HU-CUE-002 · El aviso fijo respeta la zona segura', async ({ page }) => {
  await openSignedIn(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const button = page.getByRole('button', { name: 'Escribir el código' });
  await expect(button).toBeVisible();
  const before = await boxOf(button);
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--safe-area-inset-bottom', '24px');
  });
  expect((await boxOf(button)).y).toBeCloseTo(before.y - 24, 0);
  const { y, height } = await boxOf(notice(page));
  expect(y + height).toBeCloseTo(667, 0);
});

test('HU-CUE-002 · Con movimiento reducido el éxito no se anima', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockVerified(page);
  await openSignedIn(page, '/verify-email');
  await codeField(page).pressSequentially(CODE);
  await expect(success(page)).toBeVisible();
  await page.waitForTimeout(100);
  const running = await page.evaluate(
    () => document.getAnimations().filter(({ playState }) => playState === 'running').length,
  );
  expect(running).toBe(0);
});

test.describe('HU-CUE-002 · Idiomas', () => {
  // Con sesión manda el idioma de la cuenta, no el del navegador.
  test.use({ locale: 'en-US', accountLocale: 'en' });

  test('aviso, diálogo y errores en inglés', async ({ page }) => {
    await mockVerifyError(page, 422, 'code_invalid', { attemptsLeft: 1 });
    await openSignedIn(page);
    const bar = page.getByRole('complementary', { name: 'Email verification' });
    await expect(bar).toContainText('Verify your email to book and shop');
    await bar.getByRole('button', { name: 'Enter the code' }).click();
    const sheet = page.getByRole('dialog', { name: 'Verify your email' });
    await expect(sheet).toContainText('We sent a 6 digit code to ana@correo.com');
    await page.getByRole('textbox', { name: 'Code' }).pressSequentially('111111');
    await expect(codeError(page)).toHaveText('The code isn’t correct. You have 1 attempt left');
    await mockVerifyError(page, 410, 'code_expired');
    await page.getByRole('textbox', { name: 'Code' }).pressSequentially('222222');
    await expect(codeError(page)).toHaveText('This code no longer works. Ask for a new one');
  });
});
