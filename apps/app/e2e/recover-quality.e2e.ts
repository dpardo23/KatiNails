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
import { expect, field, question, test } from './support/register.ts';
import {
  EMAIL,
  fillReset,
  mockChanged,
  mockConfirmError,
  mockSent,
  newPassword,
  openRecover,
  reachCode,
  saveButton,
  sendButton,
  SUCCESS,
} from './support/recover.ts';
import { CODE, codeError, codeField } from './support/verify-email.ts';

// Palabras en otros idiomas: valen solo en este archivo.
// cspell:words cadastrado enviamos estiver senha você

/** Los dos pasos, cada uno vacío y con errores, y el aviso del final. */
async function eachScreen(page: Page, review: () => Promise<void>) {
  await review();
  await sendButton(page).click();
  await expect(page.locator('#email-error')).not.toBeEmpty();
  await review();
  await reachCode(page);
  await review();
  await saveButton(page).click();
  await expect(page.locator('#confirmPassword-error')).not.toBeEmpty();
  await review();
  await mockConfirmError(page, 500, 'internal_error');
  await fillReset(page);
  await saveButton(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await review();
  await mockChanged(page);
  await codeField(page).fill(CODE);
  await saveButton(page).click();
  await expect(page.getByText(SUCCESS)).toBeVisible();
  await review();
}

test('HU-CUE-006 · Accesibilidad: axe sin fallas en los dos pasos, también con errores', async ({
  page,
}) => {
  await openRecover(page);
  await eachScreen(page, () => expectNoAxeProblems(page));
});

test('HU-CUE-006 · Accesibilidad: foco, paso anunciado y autocompletado', async ({ page }) => {
  await openRecover(page);
  await expect(field(page, 'Correo')).toBeFocused();
  await expect(field(page, 'Correo')).toHaveAttribute('autocomplete', 'email');
  const announced = page.getByRole('status').filter({ hasText: 'Recupera tu contraseña, paso' });
  await expect(announced).toHaveText('Recupera tu contraseña, paso 1 de 2');
  await field(page, 'Correo').fill(EMAIL);
  await page.keyboard.press('Enter');

  await expect(codeField(page)).toBeFocused();
  await expect(announced).toHaveText('Recupera tu contraseña, paso 2 de 2');
  await expect(codeField(page)).toHaveAccessibleDescription(
    'Si el correo está registrado, te enviamos un código',
  );
  await expect(codeField(page)).toHaveAttribute('autocomplete', 'one-time-code');
  for (const label of ['Contraseña nueva', 'Repite la contraseña']) {
    await expect(field(page, label)).toHaveAttribute('autocomplete', 'new-password');
  }
  await expect(page.locator('input[autocomplete=username]')).toHaveValue(EMAIL);
});

async function expectGoodLayout(page: Page) {
  await settled(page);
  // El título, el logotipo a 20 px, y el resto a 16 o 14. El código va con la letra del título.
  const sizes = await page.evaluate(textSizes);
  expect(sizes.filter((size) => size < 0.875)).toEqual([]);
  expect(sizes.length).toBeLessThanOrEqual(4);
  expect(await outsideWidth(page)).toEqual([]);
  expect(await page.evaluate(shortTargets)).toEqual([]);
  expect(await extraWidth(page)).toBe(0);
  await expect(page.locator('main .button-primary')).toHaveCount(1);
  for (const control of await page.locator('main input:not([hidden], [type=checkbox])').all()) {
    await expect(control).toHaveCSS('font-size', '16px');
    expect((await boxOf(control)).width).toBeLessThanOrEqual(640);
  }
}

for (const [width, height] of [
  [320, 568],
  [375, 667],
  [820, 1180],
  [1180, 820],
  [1440, 900],
] as const) {
  test(`HU-CUE-006 · Diseño a ${String(width)} × ${String(height)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openRecover(page);
    await expect(sendButton(page)).toBeInViewport({ ratio: 1 });
    await eachScreen(page, () => expectGoodLayout(page));
    // El aviso no tapa el formulario.
    const notice = await boxOf(page.getByText(SUCCESS));
    const title = await boxOf(question(page, 'Inicia sesión'));
    expect(title.y).toBeGreaterThanOrEqual(notice.y + notice.height);
  });
}

/** Etiquetas que se salen de su campo o tapan el ojo. */
const looseLabels = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('.floating-label'))
      .filter((label) => {
        const box = label.parentElement?.getBoundingClientRect();
        const eye = label.parentElement?.querySelector('button svg')?.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(label);
        const text = range.getBoundingClientRect();
        if (!box) return true;
        return (
          text.top < box.top || text.bottom > box.bottom || text.right > (eye?.left ?? box.right)
        );
      })
      .map(({ textContent }) => textContent),
  );

for (const width of [360, 392]) {
  test(`HU-CUE-006 · Con la letra al 200 % a ${String(width)} px nada se corta`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openRecover(page);
    await doubleText(page);
    await eachScreen(page, async () => {
      await settled(page);
      expect(await extraWidth(page)).toBeLessThanOrEqual(0);
      expect(await outsideWidth(page)).toEqual([]);
      expect(await looseLabels(page)).toEqual([]);
      expect(await page.evaluate(shortTargets)).toEqual([]);
    });
  });
}

for (const [locale, texts] of [
  [
    'en-US',
    {
      title: 'Recover your password',
      email: 'Email',
      send: 'Send code',
      sent: 'If the email is registered, we sent you a code',
      password: 'New password',
      save: 'Save password',
    },
  ],
  [
    'pt-BR',
    {
      title: 'Recupere sua senha',
      email: 'Email',
      send: 'Enviar código',
      sent: 'Se o email estiver cadastrado, enviamos um código para você',
      password: 'Senha nova',
      save: 'Salvar senha',
    },
  ],
] as const) {
  test.describe(`HU-CUE-006 · Idiomas: ${locale}`, () => {
    test.use({ locale });

    test('HU-CUE-006 · los dos pasos', async ({ page }) => {
      await mockSent(page);
      await page.goto('/recover');
      await expect(question(page, texts.title)).toBeVisible();
      await field(page, texts.email).fill(EMAIL);
      await page.getByRole('button', { name: texts.send }).click();
      await expect(page.getByText(texts.sent)).toBeVisible();
      await expect(field(page, texts.password)).toBeVisible();
      await expect(page.getByRole('button', { name: texts.save })).toBeVisible();
    });
  });
}

test('HU-CUE-006 · El error del código no mueve lo escrito fuera de la vista', async ({ page }) => {
  await openRecover(page);
  await mockConfirmError(page, 422, 'code_expired');
  await reachCode(page);
  await fillReset(page);
  await saveButton(page).click();
  await expect(codeError(page)).toBeInViewport();
  await expect(newPassword(page)).toHaveAttribute('aria-invalid', 'false');
});
