import type { Page } from '@playwright/test';
import { expect, field, question, storeSession, test } from './support/register.ts';
import { expireWhileSending, expiredDialog, kept } from './support/session.ts';
import { mockVerified, notice, success, watch } from './support/verify-email.ts';

/** Entra esa cuenta en otra pestaña, con "Mantener sesión". */
async function signInElsewhere(page: Page, sub: string) {
  const other = await page.context().newPage();
  await storeSession(other, { sub });
  await other.close();
}

test.describe('HU-CUE-004 · Otra pestaña entra con el diálogo abierto', () => {
  test('HU-CUE-004 · con otra cuenta, no queda nada de la anterior', async ({ page }) => {
    const sent = watch(page, '/email-verifications');
    await expireWhileSending(page);
    const restarted = page.waitForEvent('load');
    await signInElsewhere(page, 'bea');
    await restarted;
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('ana@correo.com')).toHaveCount(0);
    expect((await kept(page)).draft).toBeNull();
    // Y tampoco pasa a la sesión de la otra.
    await expect(notice(page)).toHaveCount(0);
    await page.goto('/login');
    await expect(question(page, 'Inicia sesión')).toBeVisible();
    await expect(field(page, 'Correo')).toHaveValue('');
    expect(sent).toHaveLength(1);
  });

  test('HU-CUE-004 · con la misma cuenta, sigue sola y lo escrito se envía', async ({ page }) => {
    const sent = watch(page, '/email-verifications');
    await expireWhileSending(page);
    await mockVerified(page);
    await signInElsewhere(page, 'u1');
    await expect(success(page)).toBeFocused();
    await expect(expiredDialog(page)).toHaveCount(0);
    expect(sent).toHaveLength(2);
    expect((await kept(page)).draft).toBeNull();
  });
});
