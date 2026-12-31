import type { Page } from '@playwright/test';
import {
  ACCEPTANCES,
  acceptTerms,
  DESIGN,
  goInApp,
  later,
  LEGAL_UPDATE,
  mockAccepted,
  mockAcceptError,
  openLegalUpdate,
  settle,
  submit,
} from './support/legal-update.ts';
import { mockSignedIn, signIn } from './support/login.ts';
import { expect, hold, mockApi, PASSWORD, signedIn, test } from './support/register.ts';
import {
  AUTH_TOKEN,
  expiredDialog,
  kept,
  logoutButton,
  mockLogout,
  mockRenewalRejected,
  signInFromDialog,
} from './support/session.ts';
import { watch } from './support/verify-email.ts';

const PATH = '/legal-acceptances';
const BEA = { sub: 'bea' };

/** Acepta, y la respuesta queda en camino hasta llamar a la función que devuelve. */
async function acceptSlowly(page: Page, returnTo: string) {
  const release = await hold(page, ACCEPTANCES);
  const sent = watch(page, PATH);
  await openLegalUpdate(page, undefined, `/legal-update?returnTo=${encodeURIComponent(returnTo)}`);
  await acceptTerms(page).check();
  await submit(page).click();
  await expect.poll(() => sent.length).toBe(1);
  return { release, sent };
}

/** Cierra la sesión y entra Bea, sin recargar la app. */
async function changeToBea(page: Page) {
  await mockLogout(page);
  await logoutButton(page).click();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  await mockSignedIn(page, BEA);
  await signIn(page);
  await expect(page).toHaveURL('/');
}

/**
 * Llega la respuesta de una sesión vencida, y la app no hace nada más con ella. El diálogo de entrar
 * se descarga recién al abrirse: se vería antes en los archivos pedidos que en la pantalla.
 */
async function expectQuietEnd(page: Page, release: () => void) {
  const downloads: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/assets/')) downloads.push(request.url());
  });
  release();
  await expect.poll(async () => (await kept(page)).session).toBeNull();
  await settle(page);
  expect(downloads).toEqual([]);
  await expect(expiredDialog(page)).toHaveCount(0);
}

test.describe('HU-CUE-008 · Sale de la pantalla antes de la respuesta', () => {
  test('HU-CUE-008 · la sesión venció: no pide entrar ni envía otra vez', async ({ page }) => {
    await mockRenewalRejected(page);
    await mockAcceptError(page, 401, 'session_expired');
    const { release, sent } = await acceptSlowly(page, DESIGN);
    await later(page).click();
    await expect(page).toHaveURL(DESIGN);
    await expect(page.getByRole('heading', { level: 1, name: 'Katinails' })).toBeVisible();
    await expectQuietEnd(page, release);
    expect(sent).toHaveLength(1);
  });

  test('HU-CUE-008 · tampoco mientras carga la pantalla siguiente', async ({ page }) => {
    await mockRenewalRejected(page);
    await mockAcceptError(page, 401, 'session_expired');
    const showProfile = await hold(page, '**/assets/profile-*.js');
    const { release, sent } = await acceptSlowly(page, '/profile');
    await later(page).click();
    await expect(page).toHaveURL('/profile');
    await expectQuietEnd(page, release);
    expect(sent).toHaveLength(1);
    showProfile();
  });

  test('HU-CUE-008 · entró otra cuenta: no se envía a su nombre', async ({ page }) => {
    await mockAcceptError(page, 401, 'session_expired');
    const { release, sent } = await acceptSlowly(page, '/profile');
    await later(page).click();
    await changeToBea(page);
    await mockApi(page, 200, { ...signedIn(BEA).session, user: { id: 'bea' } }, AUTH_TOKEN);
    const renewed = page.waitForResponse(AUTH_TOKEN);
    release();
    await (await renewed).finished();
    await settle(page);
    expect(sent).toHaveLength(1);
    await expect(expiredDialog(page)).toHaveCount(0);
  });

  test('HU-CUE-008 · entró otra cuenta: sus documentos siguen pendientes', async ({ page }) => {
    await mockAccepted(page);
    const { release } = await acceptSlowly(page, '/profile');
    await later(page).click();
    await changeToBea(page);
    await goInApp(page, LEGAL_UPDATE);
    await expect(acceptTerms(page)).toBeVisible();
    const answered = page.waitForResponse(ACCEPTANCES);
    release();
    await (await answered).finished();
    await settle(page);
    await expect(page).toHaveURL(LEGAL_UPDATE);
    await expect(acceptTerms(page)).toBeVisible();
  });
});

test('HU-CUE-008 · Vuelve atrás con el diálogo abierto: entrar no acepta', async ({ page }) => {
  await mockRenewalRejected(page);
  await mockAcceptError(page, 401, 'session_expired');
  await mockSignedIn(page);
  const sent = watch(page, PATH);
  await openLegalUpdate(page);
  await later(page).click();
  await goInApp(page, LEGAL_UPDATE);
  await acceptTerms(page).check();
  await submit(page).click();
  await expect(expiredDialog(page).getByText('Comprobación de seguridad lista')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(DESIGN);
  await expiredDialog(page).getByLabel('Correo', { exact: true }).fill('ana@correo.com');
  await signInFromDialog(page, PASSWORD);
  await expect(expiredDialog(page)).toHaveCount(0);
  await settle(page);
  expect(sent).toHaveLength(1);
});
