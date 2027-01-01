import type { Page } from '@playwright/test';
import {
  deliver,
  expectGoogleReady,
  GOOGLE_SESSIONS,
  mockGoogleSignedIn,
} from './support/google.ts';
import {
  alertOf,
  completeStep,
  mockNewAccount,
  mockOnboardingError,
  mockProfileCreated,
  mockProfileExists,
  ONBOARDING,
  ONBOARDING_PATH,
  openOnboarding,
  signInWithGoogle,
  startButton,
  welcome,
} from './support/google-onboarding.ts';
import { expect, fakeJwt, hold, question, SESSION_KEY, test } from './support/register.ts';
import { DESIGN, loggedOut, mockLogout, watchClosed } from './support/session.ts';
import { watch } from './support/verify-email.ts';

const KEYS = [SESSION_KEY, 'katinails.onboarding'];

/** Pasa la sesión al teléfono, como con "Mantener sesión": la ven todas las pestañas. */
const keepSession = (page: Page) =>
  page.evaluate((keys) => {
    for (const key of keys) {
      localStorage.setItem(key, sessionStorage.getItem(key) ?? '');
      sessionStorage.removeItem(key);
    }
  }, KEYS);

/** Otra pestaña del mismo navegador, todavía sin la app. */
async function openTab(page: Page) {
  const tab = await page.context().newPage();
  await mockNewAccount(tab);
  await tab.route('**/en-blanco', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await tab.goto('/en-blanco');
  return tab;
}

test('HU-CUE-020 · Terminó el paso en otra pestaña: esta sigue a su destino', async ({ page }) => {
  await openOnboarding(page);
  await keepSession(page);
  const other = await openTab(page);
  await other.goto(ONBOARDING);
  await completeStep(other);

  await mockProfileCreated(page);
  await completeStep(page);
  await startButton(page).click();
  await expect(page).toHaveURL(DESIGN);

  await mockOnboardingError(other, 409, 'profile_already_exists');
  await mockProfileExists(other);
  await startButton(other).click();
  await expect(other).toHaveURL(DESIGN);
  await expect(question(other, 'Katinails')).toBeVisible();
  await expect(alertOf(other)).toHaveCount(0);
});

test('HU-CUE-020 · Puede salir de su sesión', async ({ page }) => {
  await mockLogout(page);
  const closed = watchClosed(page);
  await openOnboarding(page);
  await page.getByRole('button', { name: 'Usar otra cuenta' }).click();
  await expect(page).toHaveURL('/login');
  await expect(loggedOut(page)).toBeVisible();
  await expect.poll(() => closed).toEqual(['u1']);
  // Tampoco queda su nombre.
  const kept = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(kept).not.toContain('Pérez');
  await page.goto('/');
  await expect(question(page, 'Katinails')).toBeVisible();
  await expect(page).toHaveURL('/');
});

test('HU-CUE-020 · Cerró la sesión en una pestaña: su copia tampoco guarda el nombre', async ({
  page,
}) => {
  await mockLogout(page);
  await openOnboarding(page);
  const copy = await openTab(page);
  const saved = await page.evaluate(
    (keys) => keys.map((key) => [key, sessionStorage.getItem(key) ?? ''] as const),
    KEYS,
  );
  await copy.evaluate((items) => {
    for (const [key, value] of items) sessionStorage.setItem(key, value);
  }, saved);
  await copy.goto(ONBOARDING);
  await expect(welcome(copy)).toBeVisible();

  await page.getByRole('button', { name: 'Usar otra cuenta' }).click();
  await expect(copy).toHaveURL(/\/login\?returnTo=/);
  const kept = await copy.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(kept).not.toContain('Pérez');
});

for (const path of ['/login', '/register']) {
  test(`HU-CUE-020 · Salió de ${path} con Google en espera: llega al paso`, async ({ page }) => {
    await mockNewAccount(page);
    const release = await hold(page, GOOGLE_SESSIONS);
    await page.goto(path);
    const asked = page.waitForRequest(GOOGLE_SESSIONS);
    await signInWithGoogle(page);
    await asked;
    await page.getByRole('link', { name: 'Katinails, ir al inicio' }).click();
    await expect(question(page, 'Katinails')).toBeVisible();
    await expect(page).toHaveURL('/');
    release();
    await expect(welcome(page)).toBeVisible();
    await expect(page).toHaveURL('/complete-profile');
  });
}

test('HU-CUE-020 · Entró otra cuenta: lo de Ana no se envía a su nombre', async ({ page }) => {
  // La sesión de Ana se cierra en el servidor cuando la reemplaza la de Bea.
  await mockLogout(page);
  await openOnboarding(page);
  await keepSession(page);
  const saved = await page.evaluate(
    (keys) => keys.map((key) => [key, localStorage.getItem(key) ?? ''] as const),
    KEYS,
  );
  await page.evaluate(() => {
    localStorage.clear();
  });

  // Bea entra con Google y, mientras espera, Ana entra en otra pestaña.
  const claims = { sub: 'u2', session_id: 's2' };
  await mockGoogleSignedIn(page, { needsOnboarding: true, claims });
  const release = await hold(page, GOOGLE_SESSIONS);
  await page.goto('/login');
  await expectGoogleReady(page);
  const asked = page.waitForRequest(GOOGLE_SESSIONS);
  await deliver(page, fakeJwt({ given_name: 'Bea', family_name: 'Rojas' }));
  await asked;
  const other = await openTab(page);
  await other.evaluate((items) => {
    for (const [key, value] of items) localStorage.setItem(key, value);
  }, saved);
  await page.getByRole('link', { name: 'Katinails, ir al inicio' }).click();
  await expect(welcome(page)).toBeVisible();
  release();
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('katinails.onboarding')))
    .toContain('Bea');

  const sent = watch(page, ONBOARDING_PATH);
  await mockProfileCreated(page);
  await completeStep(page);
  await startButton(page).click();
  await page.waitForTimeout(300);
  expect(sent).toEqual([]);
  await expect(welcome(page, 'Te damos la bienvenida, Bea')).toBeVisible();
});
