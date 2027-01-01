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
  ONBOARDINGS,
  openOnboarding,
  signInWithGoogle,
  startButton,
  welcome,
} from './support/google-onboarding.ts';
import {
  expect,
  fakeJwt,
  field,
  hold,
  mockApi,
  question,
  SESSION_KEY,
  signedIn,
  test,
} from './support/register.ts';
import { AUTH_TOKEN, DESIGN, loggedOut, mockLogout, watchClosed } from './support/session.ts';
import { watch } from './support/verify-email.ts';

const KEYS = [SESSION_KEY, 'katinails.onboarding'];
const BEA = { sub: 'u2', session_id: 's2' };
/** El token que da Google. */
const BEA_TOKEN = fakeJwt({ given_name: 'Bea', family_name: 'Rojas' });
const BEA_WELCOME = 'Te damos la bienvenida, Bea';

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

for (const [destination, path, title] of [
  ['/', '/login', 'Katinails'],
  ['/profile?a=1', `/login?returnTo=${encodeURIComponent('/profile?a=1')}`, 'Perfil'],
] as const) {
  test(`HU-CUE-020 · La red se corta al terminar: igual llega a ${destination}`, async ({
    page,
    context,
  }) => {
    await openOnboarding(page, { path });
    await page.reload();
    await completeStep(page);
    // Espera a que bajen las pantallas siguientes. cspell:ignore networkidle
    await page.waitForLoadState('networkidle');
    await mockProfileCreated(page);
    await page.route(ONBOARDINGS, async (route) => {
      if (route.request().method() === 'POST') await context.setOffline(true);
      await route.fallback();
    });
    await startButton(page).click();
    // Sin red, una recarga dejaría la página de error del navegador.
    await expect(question(page, title)).toBeVisible();
    await expect(page).toHaveURL(destination);
  });
}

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

test('HU-CUE-020 · Sin conexión también puede usar otra cuenta', async ({ page, context }) => {
  await mockLogout(page);
  await openOnboarding(page);
  // Al recargar, la pantalla de entrada ya no está en memoria.
  await page.reload();
  await expect(welcome(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Usar otra cuenta' }).click();
  await expect(question(page, 'Inicia sesión')).toBeVisible();
  await expect(page).toHaveURL('/login');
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

/** Bea entra con Google y, mientras espera, aquí se ve el paso de Ana, que entró en otra pestaña. */
async function openWithBeaWaiting(page: Page) {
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

  await mockGoogleSignedIn(page, { needsOnboarding: true, claims: BEA });
  const release = await hold(page, GOOGLE_SESSIONS);
  await page.goto('/login');
  await expectGoogleReady(page);
  const asked = page.waitForRequest(GOOGLE_SESSIONS);
  await deliver(page, BEA_TOKEN);
  await asked;
  const other = await openTab(page);
  await other.evaluate((items) => {
    for (const [key, value] of items) localStorage.setItem(key, value);
  }, saved);
  await page.getByRole('link', { name: 'Katinails, ir al inicio' }).click();
  await expect(welcome(page)).toBeVisible();

  /** Bea termina de entrar. */
  return async () => {
    release();
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('katinails.onboarding')))
      .toContain('Bea');
  };
}

/** La API ya no acepta la sesión de Ana. La que se renueva es la guardada, que es la de Bea. */
async function mockAnaExpired(page: Page) {
  await mockOnboardingError(page, 401, 'session_expired');
  await mockApi(page, 200, { ...signedIn(BEA).session, user: { id: BEA.sub } }, AUTH_TOKEN);
}

const ANSWERS = [
  ['su perfil creado', mockProfileCreated],
  ['su sesión vencida', mockAnaExpired],
] as const;

/** Envía el paso y deja la respuesta en espera. */
async function sendHeld(
  page: Page,
  mockAnswer: (page: Page) => Promise<void> = mockProfileCreated,
) {
  await mockAnswer(page);
  const release = await hold(page, ONBOARDINGS);
  await completeStep(page);
  const asked = page.waitForRequest(ONBOARDINGS);
  await startButton(page).click();
  await asked;
  return release;
}

test('HU-CUE-020 · Entró otra cuenta: lo de Ana no se envía a su nombre', async ({ page }) => {
  const enterBea = await openWithBeaWaiting(page);
  await enterBea();

  const sent = watch(page, ONBOARDING_PATH);
  await mockProfileCreated(page);
  await completeStep(page);
  await startButton(page).click();
  await page.waitForTimeout(300);
  expect(sent).toEqual([]);
  await expect(welcome(page, BEA_WELCOME)).toBeVisible();
});

for (const [answerName, mockAnswer] of ANSWERS) {
  test(`HU-CUE-020 · Entró otra cuenta mientras se enviaba lo de Ana, con ${answerName}: sigue su paso`, async ({
    page,
  }) => {
    const enterBea = await openWithBeaWaiting(page);
    const answer = await sendHeld(page, mockAnswer);
    await enterBea();
    answer();
    await expect(welcome(page, BEA_WELCOME)).toBeVisible();
  });

  test(`HU-CUE-020 · Salió mientras se enviaba, con ${answerName}: no borra lo que escribe otra cuenta`, async ({
    page,
  }) => {
    await mockLogout(page);
    await openOnboarding(page);
    const answer = await sendHeld(page, mockAnswer);
    await page.getByRole('button', { name: 'Usar otra cuenta' }).click();
    await expect(loggedOut(page)).toBeVisible();
    await mockGoogleSignedIn(page, { needsOnboarding: true, claims: BEA });
    await expectGoogleReady(page);
    await deliver(page, BEA_TOKEN);
    await expect(welcome(page, BEA_WELCOME)).toBeVisible();
    await field(page, 'Nombres').fill('Beatriz');

    const answered = page.waitForResponse(ONBOARDINGS);
    answer();
    await answered;
    await page.waitForTimeout(300);
    await expect(field(page, 'Nombres')).toHaveValue('Beatriz');
  });
}

test('HU-CUE-020 · Al terminar Ana, lo de otra cuenta sigue guardado', async ({ page }) => {
  await openOnboarding(page);
  await keepSession(page);
  const answer = await sendHeld(page);
  // Bea entró en otra pestaña y esta todavía no se entera: en la misma página no hay evento.
  const pending = { accountId: BEA.sub, firstNames: 'Bea', lastNames: 'Rojas', isRestarted: false };
  await page.evaluate(
    (items) => {
      for (const [key, value] of items) localStorage.setItem(key, value);
    },
    [
      [SESSION_KEY, JSON.stringify(signedIn(BEA).session)],
      ['katinails.onboarding', JSON.stringify(pending)],
    ] as const,
  );
  answer();
  await expect(welcome(page, BEA_WELCOME)).toBeVisible();
});
