import type { Page } from '@playwright/test';
import { mockSignedIn, openLogin, SESSIONS, signIn } from './support/login.ts';
import {
  API,
  expect,
  fakeJwt,
  fillForm,
  mockApi,
  mockCreated,
  openRegister,
  question,
  REQUEST_ID,
  SESSION_KEY,
  signedIn,
  storeSession,
  submitButton,
  test,
} from './support/register.ts';
import { AUTH_TOKEN, loggedOut, logoutButton, mockLogout, watchClosed } from './support/session.ts';
import {
  CODE,
  codeField,
  dialog as codeDialog,
  notice as verifyNotice,
  openDialog,
  VERIFY,
  watch,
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

/** La dirección cambia antes de que "/register" termine de bajar: hasta entonces sigue el formulario. */
async function leaveLogin(page: Page) {
  await expect(page).toHaveURL('/register');
  await expect(question(page, 'Inicia sesión')).toBeHidden();
}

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
  let closed: unknown[];

  test.beforeEach(async ({ page }) => {
    await mockLogout(page);
    closed = watchClosed(page);
    await openLogin(page);
    await mockSignedIn(page, BEA, { emailVerified: true });
    await mockCreated(page, BEA);
  });

  test('HU-CUE-003 · dos inicios de sesión, el primero tarda en responder', async ({ page }) => {
    const { asked, answerLate } = await holdFirst(page, SESSIONS, 201, signedIn(ANA));
    await signIn(page);
    await asked;
    await registerLink(page).click();
    await leaveLogin(page);
    await page.goBack();
    await signInBea(page);
    await answerLate();
    await expect.poll(() => closed).toEqual(['ana']);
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
    await leaveLogin(page);
    await page.goBack();
    await signInBea(page);
    await answerLate();
    await expect.poll(() => closed).toEqual(['ana']);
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
    await expect.poll(() => closed).toEqual(['ana']);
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
    await expect.poll(() => closed).toEqual(['ana']);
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

test.describe('HU-CUE-004 · Un envío no sigue si la pestaña cambió de cuenta', () => {
  const EXPIRED = [401, { error: 'session_expired', request_id: REQUEST_ID }] as const;

  test.beforeEach(async ({ page }) => {
    await mockLogout(page);
    await storeSession(page, ANA);
    await page.goto('/profile');
  });

  /** Ana envía el código y, antes de la respuesta, cierra su sesión. */
  async function leaveWhileSending(page: Page, [status, json]: readonly [number, unknown]) {
    const late = await holdFirst(page, VERIFY, status, json);
    await openDialog(page);
    await codeField(page).pressSequentially(CODE);
    await late.asked;
    await codeDialog(page).getByRole('button', { name: 'Más tarde' }).click();
    await logoutButton(page).click();
    await expect(loggedOut(page)).toBeVisible();
    await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
    return late;
  }

  test('HU-CUE-004 · después de salir, no se pide entrar ni queda el correo', async ({ page }) => {
    const { answerLate } = await leaveWhileSending(page, EXPIRED);
    await answerLate();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // Al volver a "/login" tampoco aparece escrito.
    await registerLink(page).click();
    await leaveLogin(page);
    await page.goBack();
    await expect(question(page, 'Inicia sesión')).toBeVisible();
    await expect(page.getByLabel('Correo', { exact: true })).toHaveValue('');
  });

  for (const [name, answer] of [
    ['con la sesión vencida', EXPIRED],
    ['con éxito', [200, { emailVerified: true }]],
  ] as const) {
    test(`HU-CUE-004 · después de que entra otra cuenta, ${name}`, async ({ page }) => {
      const sent = watch(page, '/email-verifications');
      const { answerLate } = await leaveWhileSending(page, answer);
      await mockApi(page, 200, { ...signedIn(BEA).session, user: { id: 'bea' } }, AUTH_TOKEN);
      await mockSignedIn(page, BEA);
      await signIn(page);
      await expect(page).toHaveURL('/');
      await expect(verifyNotice(page)).toBeVisible();
      await answerLate();
      expect(sent).toHaveLength(1);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(verifyNotice(page)).toBeVisible();
      expect(await savedAccounts(page)).toEqual({ tab: 'bea', kept: null });
    });
  }
});

test('HU-CUE-004 · Al registrarse con una sesión abierta, la de antes se cierra', async ({
  page,
}) => {
  await mockLogout(page);
  await storeSession(page, ANA);
  const token = await page.evaluate((key) => {
    const { access_token } = JSON.parse(localStorage.getItem(key) ?? '') as {
      access_token: string;
    };
    return access_token;
  }, SESSION_KEY);
  await mockCreated(page, BEA);
  const closed = watch(page, '/logout?scope=local');
  await openRegister(page);
  await fillForm(page);
  await submitButton(page).click();
  await expect(question(page, 'Verifica tu correo')).toBeVisible();
  await expect.poll(() => closed.length).toBe(1);
  expect(closed[0]?.headers['authorization']).toBe(`Bearer ${token}`);
  expect(await savedAccounts(page)).toEqual({ tab: 'bea', kept: null });
});
