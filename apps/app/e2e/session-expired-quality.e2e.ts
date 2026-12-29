import {
  boxOf,
  doubleText,
  expectNoAxeProblems,
  extraWidth,
  outsideWidth,
  settled,
  shortTargets,
} from './support/layout.ts';
import { mockSignInError } from './support/login.ts';
import { expect, mockApiError, PASSWORD, test } from './support/register.ts';
import { expireWhileSending, expiredDialog, mockRenewalRejected } from './support/session.ts';
import {
  CODE,
  codeError,
  codeField,
  mockVerifyError,
  openSignedIn,
  VERIFY,
} from './support/verify-email.ts';

test('HU-CUE-004 · Accesibilidad', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expireWhileSending(page);
  const sheet = expiredDialog(page);
  await expect(sheet.getByRole('heading', { name: 'Tu sesión venció' })).toBeFocused();
  await expect(sheet).toHaveAccessibleDescription(
    'Entra de nuevo para seguir. No perderás lo que estabas haciendo',
  );
  await expectNoAxeProblems(page);

  // Solo con el teclado, sin salir del diálogo.
  await page.keyboard.press('Tab');
  await expect(sheet.getByLabel('Correo', { exact: true })).toBeFocused();
  for (let press = 0; press < 10; press += 1) {
    await page.keyboard.press('Tab');
    const isOutside = await page.evaluate(() => {
      const focused = document.activeElement;
      return (
        focused !== document.body &&
        !focused?.closest('dialog')?.querySelector('#session-expired-title')
      );
    });
    expect(isOutside).toBe(false);
  }
  // Vacío: los errores también se anuncian y pasan axe.
  await sheet.getByLabel('Contraseña', { exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(sheet.getByLabel('Contraseña', { exact: true })).toHaveAccessibleDescription(
    'Escribe tu contraseña',
  );
  await expectNoAxeProblems(page);

  // Al entrar, el foco vuelve a donde estaba.
  await mockApiError(page, 422, 'code_invalid', { attemptsLeft: 4 }, VERIFY);
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(sheet).toHaveCount(0);
  await expect(codeError(page)).toContainText('El código no es correcto');
  await expect(codeField(page)).toBeFocused();
});

for (const [width, height, isDouble] of [
  [320, 568, false],
  [375, 667, false],
  [392, 800, true],
  [820, 1180, false],
  [1180, 820, false],
  [1440, 900, false],
] as const) {
  const size = `${String(width)} × ${String(height)}${isDouble ? ' con letra al 200 %' : ''}`;

  test(`HU-CUE-004 · Diseño en el teléfono: diálogo a ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expireWhileSending(page);
    if (isDouble) await doubleText(page);
    await settled(page);
    const sheet = expiredDialog(page);
    expect(await extraWidth(page)).toBeLessThanOrEqual(0);
    expect(await outsideWidth(page)).toEqual([]);
    expect(await page.evaluate(shortTargets)).toEqual([]);
    await expect(sheet.locator('.button-primary')).toHaveText(['Entrar']);
    await expect(sheet.getByLabel('Correo', { exact: true })).toHaveCSS(
      'font-size',
      isDouble ? '32px' : '16px',
    );
    const { x, y, width: wide, height: tall } = await boxOf(sheet);
    expect(x).toBeGreaterThanOrEqual(15);
    expect(x + wide).toBeLessThanOrEqual(width - 15);
    expect(y + tall).toBeLessThanOrEqual(height);
    // Con la letra al doble se desplaza por dentro; en los demás cabe entero.
    const isScrolled = await sheet.evaluate((box) => box.scrollHeight > box.clientHeight);
    if (!isDouble) expect(isScrolled).toBe(false);
  });
}

for (const accountLocale of ['es', 'en', 'pt']) {
  test.describe(`HU-CUE-004 · Diálogo a 320 px con letra al 200 %, en ${accountLocale}`, () => {
    test.use({ accountLocale });

    test('HU-CUE-004 · no se desliza hacia un lado, tampoco con mensajes', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await mockRenewalRejected(page);
      await mockVerifyError(page, 401, 'session_expired');
      await openSignedIn(page);
      await doubleText(page);
      await page.locator('aside button').click();
      await page.locator('#code').pressSequentially(CODE);
      const sheet = page.getByRole('dialog').filter({ has: page.locator('#session-password') });
      const extra = () => sheet.evaluate((box) => box.scrollWidth - box.clientWidth);
      await expect(sheet).toBeVisible();
      await settled(page);
      expect(await extra()).toBe(0);
      await sheet.locator('[type=submit]').click();
      await expect(sheet.locator('#session-password-error')).not.toBeEmpty();
      expect(await extra()).toBe(0);
      await mockSignInError(page, 429, 'rate_limited', { retryAfter: 120 });
      await sheet.locator('#session-password').fill(PASSWORD);
      await sheet.locator('[type=submit]').click();
      await expect(sheet.getByRole('alert')).toBeVisible();
      expect(await extra()).toBe(0);
    });
  });
}

test.describe('HU-CUE-004 · Idiomas', () => {
  test.use({ accountLocale: 'en' });

  test('HU-CUE-004 · el diálogo y sus mensajes en inglés', async ({ page }) => {
    await mockRenewalRejected(page);
    await mockVerifyError(page, 401, 'session_expired');
    await openSignedIn(page);
    await page.getByRole('button', { name: 'Enter the code' }).click();
    await page.getByRole('textbox', { name: 'Code' }).pressSequentially(CODE);
    const sheet = page.getByRole('dialog', { name: 'Your session expired' });
    await expect(sheet).toContainText(
      'Sign in again to continue. You won’t lose what you were doing',
    );
    await sheet.getByRole('button', { name: 'Sign in' }).click();
    await expect(sheet).toContainText('Enter your password');
  });
});
