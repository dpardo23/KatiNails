import type { Page } from '@playwright/test';
import { mockSignedIn, openLogin, SESSIONS, signIn } from './support/login.ts';
import {
  API,
  expect,
  fakeJwt,
  fillForm,
  mockCreated,
  question,
  REQUEST_ID,
  SESSION_KEY,
  signedIn,
  storeSession,
  submitButton,
  test,
} from './support/register.ts';
import {
  CODE,
  codeField,
  notice as verifyNotice,
  openDialog,
  VERIFY,
} from './support/verify-email.ts';

const ANA = { sub: 'ana' };
const BEA = { sub: 'bea' };

/** Cuenta de la sesión guardada en cada lugar. */
const savedAccounts = (page: Page) =>
  page.evaluate((key) => {
    const accountIn = (storage: Storage) => {
      const saved = storage.getItem(key);
      if (saved === null) return null;
      const { access_token } = JSON.parse(saved) as { access_token: string };
      return (JSON.parse(atob(access_token.split('.')[1] ?? '')) as { sub: string }).sub;
    };
    return { tab: accountIn(sessionStorage), kept: accountIn(localStorage) };
  }, SESSION_KEY);

/** Retiene la primera respuesta de una dirección; las demás siguen con lo simulado antes. */
async function holdFirst(page: Page, url: string, status: number, json: unknown) {
  let release: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    url,
    async (route) => {
      await wait;
      await route.fulfill({ status, headers: { 'access-control-allow-origin': '*' }, json });
    },
    { times: 1 },
  );
  const asked = page.waitForRequest(url);
  return {
    asked,
    answerLate: async () => {
      const answered = page.waitForResponse(url);
      release();
      await (await answered).finished();
      // Tiempo para que la app haga algo con ella.
      await page.waitForTimeout(500);
    },
  };
}

const registerLink = (page: Page) => page.getByRole('link', { name: 'Crea una' });

/** Entra Bea en el formulario, al que se volvió sin recargar. */
async function signInBea(page: Page) {
  await expect(question(page, 'Inicia sesión')).toBeVisible();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  await signIn(page);
  await expect(page).toHaveURL('/');
}

async function expectBeaStays(page: Page) {
  expect(await savedAccounts(page)).toEqual({ tab: 'bea', kept: null });
  await expect(page).toHaveURL('/');
  // Bea ya verificó su correo; Ana no.
  await expect(verifyNotice(page)).toHaveCount(0);
}

test.describe('HU-CUE-003 · Una respuesta tardía no cambia la sesión del envío siguiente', () => {
  test.beforeEach(async ({ page }) => {
    await openLogin(page);
    await mockSignedIn(page, BEA, { emailVerified: true });
    await mockCreated(page, BEA);
  });

  test('HU-CUE-003 · dos inicios de sesión, el primero tarda en responder', async ({ page }) => {
    const { asked, answerLate } = await holdFirst(page, SESSIONS, 201, signedIn(ANA));
    await signIn(page);
    await asked;
    await registerLink(page).click();
    await expect(page).toHaveURL('/register');
    await page.goBack();
    await signInBea(page);
    await answerLate();
    await expectBeaStays(page);
  });

  test('HU-CUE-003 · dos inicios de sesión, el primero tarda en comprobarse', async ({ page }) => {
    await page.route(
      SESSIONS,
      (route) =>
        route.fulfill({
          status: 201,
          headers: { 'access-control-allow-origin': '*' },
          json: signedIn(ANA),
        }),
      { times: 1 },
    );
    const { asked, answerLate } = await holdFirst(page, '**/auth/v1/user', 200, { id: 'ana' });
    await signIn(page);
    await asked;
    await registerLink(page).click();
    await expect(page).toHaveURL('/register');
    await page.goBack();
    await signInBea(page);
    await answerLate();
    await expectBeaStays(page);
  });

  test('HU-CUE-003 · un inicio de sesión y después un registro', async ({ page }) => {
    const { asked, answerLate } = await holdFirst(page, SESSIONS, 201, signedIn(ANA));
    await signIn(page);
    await asked;
    await registerLink(page).click();
    await fillForm(page);
    await submitButton(page).click();
    await expect(question(page, 'Verifica tu correo')).toBeVisible();
    await answerLate();
    expect(await savedAccounts(page)).toEqual({ tab: 'bea', kept: null });
    await expect(question(page, 'Verifica tu correo')).toBeVisible();
  });

  test('HU-CUE-003 · un registro y después un inicio de sesión', async ({ page }) => {
    await registerLink(page).click();
    const { asked, answerLate } = await holdFirst(page, API, 201, signedIn(ANA));
    await fillForm(page);
    await submitButton(page).click();
    await asked;
    // Las cuatro preguntas del registro.
    await page.evaluate(() => {
      history.go(-4);
    });
    await signInBea(page);
    await answerLate();
    await expectBeaStays(page);
  });
});

test('HU-CUE-003 · Si la sesión guardada cambió antes del rechazo, se queda', async ({ page }) => {
  await storeSession(page, ANA);
  await page.goto('/');
  const { asked, answerLate } = await holdFirst(page, VERIFY, 401, {
    error: 'unauthorized',
    request_id: REQUEST_ID,
  });
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await asked;
  await page.evaluate(
    ([key, token]) => {
      const saved = JSON.parse(localStorage.getItem(key) ?? '') as object;
      localStorage.setItem(key, JSON.stringify({ ...saved, access_token: token }));
    },
    [SESSION_KEY, fakeJwt(BEA)] as const,
  );
  const restarted = page.waitForEvent('load');
  await answerLate();
  // La pestaña pasa a Bea desde cero: nada de Ana sigue a la vista ni guardado.
  await restarted;
  await expect(verifyNotice(page)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('katinails.draft'))).toBeNull();
  expect(await savedAccounts(page)).toEqual({ tab: null, kept: 'bea' });
});
