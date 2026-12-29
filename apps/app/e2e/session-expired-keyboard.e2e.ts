import type { Locator, Page } from '@playwright/test';
import { boxOf, settled } from './support/layout.ts';
import { mockSignInError } from './support/login.ts';
import { expect, PASSWORD, test } from './support/register.ts';
import { expireWhileSending, expiredDialog, signInFromDialog } from './support/session.ts';

/** El teclado del teléfono: achica lo que se ve, y la página sigue midiendo lo mismo. */
const seeOnly = (page: Page, height: number) =>
  page.evaluate((visible) => {
    if (!visualViewport) throw new Error('Falta visualViewport.');
    Object.defineProperty(visualViewport, 'height', { configurable: true, value: visible });
    visualViewport.dispatchEvent(new Event('resize'));
  }, height);

/** Desliza el diálogo. El WebKit de celular no tiene rueda: ahí se imita el gesto. */
async function slide(page: Page, distance: number) {
  const isMobileWebKit = page.context().browser()?.browserType().name() === 'webkit';
  if (!isMobileWebKit) {
    await expiredDialog(page).hover();
    await page.mouse.wheel(0, distance);
    return;
  }
  await expiredDialog(page).evaluate((box, top) => {
    box.dispatchEvent(new WheelEvent('wheel', { deltaY: top, bubbles: true }));
    box.scrollBy({ top });
  }, distance);
}

/** Entero, dentro del diálogo y por encima del teclado. */
async function expectInView(page: Page, element: Locator, visible: number) {
  await settled(page);
  const sheet = await boxOf(expiredDialog(page));
  const { y, height } = await boxOf(element);
  expect(y).toBeGreaterThanOrEqual(sheet.y);
  expect(y + height).toBeLessThanOrEqual(Math.min(visible, sheet.y + sheet.height));
}

for (const [width, height, visible] of [
  [392, 776, 473],
  [1440, 900, 553],
] as const) {
  const size = `${String(width)} × ${String(visible)}`;

  test.describe(`HU-CUE-004 · El diálogo con el teclado abierto, a ${size}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height });
      await expireWhileSending(page);
    });

    const enter = (page: Page) => expiredDialog(page).getByRole('button', { name: 'Entrar' });

    test('HU-CUE-004 · se desliza por dentro hasta el final', async ({ page }) => {
      const password = expiredDialog(page).getByLabel('Contraseña', { exact: true });
      await password.focus();
      await seeOnly(page, visible);
      await expectInView(page, password, visible);
      await slide(page, 1000);
      const later = expiredDialog(page).getByRole('button', { name: 'Más tarde' });
      await expect(async () => {
        await expectInView(page, enter(page), visible);
        await expectInView(page, later, visible);
      }).toPass({ timeout: 3000 });

      // Al cerrarse el teclado vuelve a caber entero.
      await seeOnly(page, height);
      expect(
        await expiredDialog(page).evaluate((box) => box.scrollHeight - box.clientHeight),
      ).toBeLessThanOrEqual(0);
    });

    for (const [name, status, error] of [
      ['la contraseña equivocada', 401, 'invalid_credentials'],
      ['una falla', 500, 'internal_error'],
    ] as const) {
      test(`HU-CUE-004 · con ${name} se ven el mensaje y "Entrar"`, async ({ page }) => {
        await mockSignInError(page, status, error);
        await seeOnly(page, visible);
        await signInFromDialog(page, PASSWORD);
        const alert = expiredDialog(page).getByRole('alert');
        await expect(alert).toBeVisible();
        await expect(enter(page)).toBeEnabled();
        await expectInView(page, alert, visible);
        await expectInView(page, enter(page), visible);

        // Al enviar, el teclado se cierra; al volver al campo se abre otra vez.
        await seeOnly(page, height);
        await seeOnly(page, visible);
        await expectInView(page, alert, visible);
        await expectInView(page, enter(page), visible);
      });
    }
  });
}

test.describe('HU-CUE-004 · El campo, el mensaje y "Entrar" no caben juntos', () => {
  const VISIBLE = 306;
  const passwordIn = (page: Page) => expiredDialog(page).getByLabel('Contraseña', { exact: true });
  const messageIn = (page: Page) => expiredDialog(page).getByRole('alert');

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 758 });
    await expireWhileSending(page);
    await mockSignInError(page, 401, 'invalid_credentials');
    await signInFromDialog(page, PASSWORD);
    await expect(messageIn(page)).toBeVisible();
    await expect(passwordIn(page)).toBeFocused();
    // El teclado se abre por partes.
    await seeOnly(page, 370);
    await seeOnly(page, VISIBLE);
  });

  /** Lo que hace el navegador un momento después de abrir el teclado. */
  async function bringFieldLate(page: Page) {
    await page.waitForTimeout(100);
    await passwordIn(page).evaluate((input) => {
      input.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(100);
  }

  test('HU-CUE-004 · siguen a la vista aunque el navegador vuelva al campo', async ({ page }) => {
    await bringFieldLate(page);
    await expectInView(page, messageIn(page), VISIBLE);
    await expectInView(page, expiredDialog(page).getByRole('button', { name: 'Entrar' }), VISIBLE);
  });

  test('HU-CUE-004 · quien desliza se queda donde quiere', async ({ page }) => {
    await slide(page, -1000);
    const heading = expiredDialog(page).getByRole('heading', { name: 'Tu sesión venció' });
    await page.waitForTimeout(300);
    await expectInView(page, heading, VISIBLE);
  });

  test('HU-CUE-004 · quien toca el campo para escribir lo ve', async ({ page }) => {
    await seeOnly(page, 758);
    await passwordIn(page).click();
    await seeOnly(page, VISIBLE);
    await expectInView(page, passwordIn(page), VISIBLE);
    await bringFieldLate(page);
    await expectInView(page, passwordIn(page), VISIBLE);
  });
});

test('HU-CUE-004 · Con el teléfono acostado y el teclado abierto se ven el mensaje y "Entrar"', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await expireWhileSending(page);
  await seeOnly(page, 190);
  await mockSignInError(page, 401, 'invalid_credentials');
  await signInFromDialog(page, PASSWORD);
  const alert = expiredDialog(page).getByRole('alert');
  await expect(expiredDialog(page).getByLabel('Contraseña', { exact: true })).toBeFocused();
  // Mover el foco también desliza el diálogo.
  await page.waitForTimeout(200);
  await expectInView(page, alert, 190);
  await expectInView(page, expiredDialog(page).getByRole('button', { name: 'Entrar' }), 190);
});

test('HU-CUE-004 · Acercar la pantalla con los dedos no achica el diálogo', async ({ page }) => {
  await expireWhileSending(page);
  await settled(page);
  const before = await boxOf(expiredDialog(page));
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'scale', { configurable: true, value: 2 });
  });
  await seeOnly(page, 667 / 2);
  expect(await boxOf(expiredDialog(page))).toEqual(before);
});
