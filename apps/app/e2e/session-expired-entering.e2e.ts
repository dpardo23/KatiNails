import type { Page } from '@playwright/test';
import { mockSignedIn, SESSIONS } from './support/login.ts';
import { expect, hold, PASSWORD, question, test } from './support/register.ts';
import {
  DESIGN,
  expiredDialog,
  expireWhileSending,
  kept,
  LOGIN_FOR_DESIGN,
  mockLogout,
  mockRenewalRejected,
  signInFromDialog,
  watchClosed,
} from './support/session.ts';
import {
  CODE,
  codeField,
  mockVerified,
  mockVerifyError,
  notice,
  openDialog,
  openSignedIn,
  success,
  watch,
} from './support/verify-email.ts';

test.describe('HU-CUE-004 · Cerrar el diálogo cuando la sesión nueva ya se guardó', () => {
  /** Entra, y cierra el diálogo mientras se espera el idioma de la cuenta. */
  async function closeOnceSaved(page: Page) {
    const release = await hold(page, '**/rest/v1/profiles*');
    await mockVerified(page);
    await signInFromDialog(page, PASSWORD);
    await expect.poll(async () => (await kept(page)).session).not.toBeNull();
    await page.keyboard.press('Escape');
    return release;
  }

  test('HU-CUE-004 · con otra cuenta, la página empieza de nuevo', async ({ page }) => {
    const sent = watch(page, '/email-verifications');
    await expireWhileSending(page);
    await mockSignedIn(page, { sub: 'bea' });
    const restarted = page.waitForEvent('load');
    const release = await closeOnceSaved(page);
    await restarted;
    release();
    await expect(notice(page)).toBeVisible();
    await expect(page).toHaveURL(DESIGN);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((await kept(page)).draft).toBeNull();
    expect(sent).toHaveLength(1);
  });

  test('HU-CUE-004 · con la misma cuenta, lo escrito se envía', async ({ page }) => {
    const sent = watch(page, '/email-verifications');
    await expireWhileSending(page);
    const release = await closeOnceSaved(page);
    await expect(success(page)).toBeVisible();
    release();
    // Lo que faltaba de la entrada no repone el aviso.
    await page.waitForTimeout(500);
    await expect(notice(page)).toHaveCount(0);
    await expect(page).toHaveURL(DESIGN);
    expect(sent).toHaveLength(2);
  });
});

test.describe('HU-CUE-004 · "Atrás" mientras el diálogo envía', () => {
  /** Deja `path` detrás del inicio en el historial, y la sesión vencida en el inicio. */
  async function goBackWhileEntering(page: Page, path: string) {
    await mockRenewalRejected(page);
    await mockVerifyError(page, 401, 'session_expired');
    await mockSignedIn(page);
    await openSignedIn(page, path);
    await page.getByRole('link', { name: 'Katinails, ir al inicio' }).click();
    await expect(question(page, 'Katinails')).toBeVisible();
    await openDialog(page);
    await codeField(page).pressSequentially(CODE);
    await expect(expiredDialog(page)).toBeVisible();
    await mockVerified(page);
    const release = await hold(page, SESSIONS);
    const asked = page.waitForRequest(SESSIONS);
    await signInFromDialog(page, PASSWORD);
    await asked;
    await page.goBack();
    await expect(page).not.toHaveURL('/');
    release();
    await expect(expiredDialog(page)).toHaveCount(0);
    await expect(success(page)).toBeVisible();
  }

  test('HU-CUE-004 · a una pantalla pública, termina de entrar', async ({ page }) => {
    await goBackWhileEntering(page, '/register');
    await expect(page).toHaveURL('/register');
  });

  test('HU-CUE-004 · a una privada, termina de entrar y se ve', async ({ page }) => {
    await goBackWhileEntering(page, '/profile');
    await expect(page).toHaveURL('/profile');
    await expect(page.locator('h1')).toHaveText('Perfil');
  });
});

test('HU-CUE-004 · Un inicio de sesión en curso ya no cuenta al cerrar el diálogo', async ({
  page,
}) => {
  await mockLogout(page);
  const closed = watchClosed(page);
  await expireWhileSending(page);
  const release = await hold(page, SESSIONS);
  const asked = page.waitForRequest(SESSIONS);
  await signInFromDialog(page, PASSWORD);
  await asked;
  await expiredDialog(page).getByRole('button', { name: 'Más tarde' }).click();
  await expect(page).toHaveURL(LOGIN_FOR_DESIGN);
  const answered = page.waitForResponse(SESSIONS);
  release();
  await (await answered).finished();
  await page.waitForTimeout(500);
  // La que el servidor alcanzó a crear se cierra allá, sin decir nada aquí.
  await expect.poll(() => closed).toEqual(['u1']);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect((await kept(page)).session).toBeNull();
  await expect(page).toHaveURL(LOGIN_FOR_DESIGN);
  await expect(question(page, 'Inicia sesión')).toBeVisible();
});
