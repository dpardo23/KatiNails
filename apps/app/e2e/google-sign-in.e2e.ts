// cspell:ignore Verifícalo
import type { Page } from '@playwright/test';
import {
  chooseAccount,
  deliver,
  expectGoogleReady,
  GOOGLE_SCRIPT,
  googleSlot,
  mockGoogleError,
  mockGoogleSignedIn,
  openGoogle,
  sha256,
} from './support/google.ts';
import { expectNoAxeProblems } from './support/layout.ts';
import {
  fillLogin,
  keepSession,
  loginButton,
  mockSignedIn,
  mockSignInError,
  openLogin,
  SESSIONS,
  signIn,
} from './support/login.ts';
import {
  expect,
  field,
  hold,
  mockApi,
  nextButton,
  openRegister,
  PROFILE,
  question,
  REQUEST_ID,
  SESSION_KEY,
  test,
} from './support/register.ts';
import { DESIGN, LOGIN_FOR_DESIGN, mockLogout, watchClosed } from './support/session.ts';
import { notice as verifyNotice, watch } from './support/verify-email.ts';

const CLAIMED = 'Confirmamos que este correo es tuyo. La contraseña anterior ya no sirve';
const FAILED = `No pudimos iniciar tu sesión con Google. Intenta de nuevo. Código: ${REQUEST_ID}`;

const alert = (page: Page) => page.getByRole('alert');

const storedIn = (page: Page) =>
  page.evaluate((key) => {
    if (localStorage.getItem(key) !== null) return 'local';
    return sessionStorage.getItem(key) === null ? null : 'pestaña';
  }, SESSION_KEY);

/** Cuenta de la sesión guardada en la pestaña. */
const savedAccount = (page: Page) =>
  page.evaluate((key) => {
    const { access_token } = JSON.parse(sessionStorage.getItem(key) ?? '') as {
      access_token: string;
    };
    return (JSON.parse(atob(access_token.split('.')[1] ?? '')) as { sub: string }).sub;
  }, SESSION_KEY);

test.describe('HU-CUE-005 · Entrar', () => {
  test('HU-CUE-005 · Política de contenido', async ({ page }) => {
    // Un error de CSP en la consola hace fallar cualquier prueba (`support/register.ts`).
    await openLogin(page);
    const popup = await openGoogle(page);
    await expect(popup.getByRole('button')).toBeVisible();
    await popup.close();
  });

  test('HU-CUE-005 · Ventana emergente de Google', async ({ page }) => {
    await mockGoogleSignedIn(page);
    const sent = watch(page, '/sessions/google');
    const response = await page.goto(LOGIN_FOR_DESIGN);
    expect(response?.headers()['cross-origin-opener-policy']).toBe('same-origin-allow-popups');
    await chooseAccount(page);
    await expect(page).toHaveURL(DESIGN);
    expect(sent).toHaveLength(1);
    const { idToken, nonce, keepSession: keep } = sent[0]?.body as Record<string, string>;
    // A la API va en claro; a Google, su huella.
    expect(idToken).toBe(`token-${sha256(nonce ?? '')}`);
    expect(keep).toBe(false);
    expect(await storedIn(page)).toBe('pestaña');
    await expect(verifyNotice(page)).toHaveCount(0);
  });

  test('HU-CUE-005 · con "Mantener sesión iniciada", la sesión dura', async ({ page }) => {
    await mockGoogleSignedIn(page);
    const sent = watch(page, '/sessions/google');
    await openLogin(page);
    await keepSession(page).check();
    await chooseAccount(page);
    await expect(page).toHaveURL('/');
    expect(sent[0]?.body).toMatchObject({ keepSession: true });
    expect(await storedIn(page)).toBe('local');
  });

  test('HU-CUE-005 · desde el registro también sigue a la página de origen', async ({ page }) => {
    await mockGoogleSignedIn(page);
    await openRegister(page, `?returnTo=${encodeURIComponent(DESIGN)}`);
    await chooseAccount(page);
    await expect(page).toHaveURL(DESIGN);
  });

  test('HU-CUE-005 · Cierra la ventana de Google', async ({ page }) => {
    const sent = watch(page, '/sessions/google');
    await openLogin(page);
    await fillLogin(page);
    await (await openGoogle(page)).close();
    await page.waitForTimeout(300);
    await expect(page).toHaveURL('/login');
    await expect(alert(page)).toHaveCount(0);
    await expect(field(page, 'Correo')).toHaveValue('ana@correo.com');
    await expect(loginButton(page)).toBeEnabled();
    expect(sent).toEqual([]);
  });

  test('HU-CUE-005 · Cuenta tomada', async ({ page }) => {
    await mockGoogleSignedIn(page, { accountClaimed: true });
    await page.goto(`/login?returnTo=${encodeURIComponent('/profile')}`);
    await chooseAccount(page);
    await expect(page).toHaveURL('/profile');
    const claimed = page.getByRole('status').filter({ hasText: CLAIMED });
    await expect(claimed).toBeVisible();
    await expectNoAxeProblems(page);
    // Se va con la pantalla.
    await page.getByRole('link', { name: 'Katinails, ir al inicio' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByText(CLAIMED)).toHaveCount(0);
  });

  test('HU-CUE-005 · una cuenta nueva, todavía sin perfil, entra sin errores', async ({ page }) => {
    await mockGoogleSignedIn(page, { needsOnboarding: true });
    await mockApi(page, 200, [], PROFILE);
    await mockApi(page, 200, [], '**/rest/v1/profile_contacts*');
    await openLogin(page);
    await chooseAccount(page);
    await expect(page).toHaveURL('/');
    await page.goto('/profile');
    await expect(question(page, 'Perfil')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(alert(page)).toHaveCount(0);
    await expect(verifyNotice(page)).toHaveCount(0);
  });
});

test.describe('HU-CUE-005 · Errores', () => {
  test('HU-CUE-005 · Correo no verificado por Google', async ({ page }) => {
    await mockGoogleError(page, 422, 'google_email_unverified');
    await openLogin(page);
    await chooseAccount(page);
    await expect(alert(page)).toHaveText(
      'Tu cuenta de Google no tiene el correo verificado. Verifícalo en Google o entra con tu correo',
    );
    await expect(alert(page)).toBeFocused();
  });

  test('HU-CUE-005 · una cuenta que no puede usar Google sabe cómo entrar', async ({ page }) => {
    await mockGoogleError(page, 403, 'forbidden');
    for (const open of [openLogin, openRegister]) {
      await open(page);
      await chooseAccount(page);
      await expect(alert(page)).toHaveText(
        'Esta cuenta no entra con Google. Entra con tu correo y tu contraseña',
      );
      await expect(alert(page)).toBeFocused();
    }
  });

  test('HU-CUE-005 · Error inesperado', async ({ page }) => {
    for (const [status, error] of [
      [500, 'internal_error'],
      [401, 'invalid_credentials'],
    ] as const) {
      await mockGoogleError(page, status, error);
      await openLogin(page);
      await chooseAccount(page);
      await expect(alert(page)).toHaveText(FAILED);
      await expect(alert(page)).toBeFocused();
    }
  });

  test('HU-CUE-005 · desde el registro, el error se ve ahí mismo', async ({ page }) => {
    await mockGoogleError(page, 500, 'internal_error');
    await openRegister(page);
    await chooseAccount(page);
    await expect(alert(page)).toHaveText(FAILED);
    await expect(nextButton(page)).toBeEnabled();
  });

  test('HU-CUE-005 · muchos intentos: cuenta lo que falta y después deja seguir', async ({
    page,
  }) => {
    await mockGoogleError(page, 429, 'rate_limited', { retryAfter: 2 });
    await openLogin(page);
    await chooseAccount(page);
    await expect(alert(page)).toContainText('Intenta de nuevo en');
    await expect(googleSlot(page)).toHaveAttribute('inert');
    await expect(alert(page)).toHaveCount(0, { timeout: 5000 });
    await expect(googleSlot(page)).not.toHaveAttribute('inert');
  });

  test('HU-CUE-005 · sin respuesta, el mismo token repite la llave y el cuerpo', async ({
    page,
  }) => {
    const sent = watch(page, '/sessions/google');
    await page.route('**/functions/v1/api/sessions/google', (route) =>
      route.request().method() === 'POST' ? route.abort() : route.fallback(),
    );
    await openLogin(page);
    await expectGoogleReady(page);
    await deliver(page, 'mismo-token');
    await expect(alert(page)).toContainText('No pudimos conectarnos');
    await mockGoogleSignedIn(page);
    await deliver(page, 'mismo-token');
    await expect(page).toHaveURL('/');
    const attempts = sent.map(({ body, headers }) => [body, headers['idempotency-key']]);
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual(attempts[0]);
  });

  test('HU-CUE-005 · un solo aviso a la vez', async ({ page }) => {
    await mockGoogleError(page, 500, 'internal_error');
    await openLogin(page);
    await mockSignInError(page, 401, 'invalid_credentials');
    await signIn(page);
    await expect(alert(page)).toHaveText('Correo o contraseña incorrectos');
    await chooseAccount(page);
    await expect(alert(page)).toHaveText(FAILED);
    await signIn(page);
    await expect(alert(page)).toHaveText('Correo o contraseña incorrectos');
  });
});

test.describe('HU-CUE-005 · Un envío a la vez', () => {
  test('HU-CUE-005 · mientras entra con Google, el formulario espera', async ({ page }) => {
    await mockGoogleSignedIn(page);
    const release = await hold(page, '**/functions/v1/api/sessions/google');
    await openLogin(page);
    await chooseAccount(page);
    await expect(page.getByRole('status').getByText('Entrando…')).toBeVisible();
    await expect(loginButton(page)).toBeDisabled();
    await expect(googleSlot(page)).toHaveAttribute('inert');
    await expect(page.locator('form [inert] #email')).toHaveCount(1);
    await expectNoAxeProblems(page);
    release();
    await expect(page).toHaveURL('/');
  });

  test('HU-CUE-005 · mientras se envía el formulario, lo de Google no cuenta', async ({ page }) => {
    const sent = watch(page, '/sessions/google');
    await openLogin(page);
    const release = await hold(page, SESSIONS);
    const popup = await openGoogle(page);
    await signIn(page);
    await expect(googleSlot(page)).toHaveAttribute('inert');
    await popup.getByRole('button').click();
    release();
    await expect(page).toHaveURL('/');
    expect(sent).toEqual([]);
  });

  test('HU-CUE-005 · una respuesta tardía de Google no reemplaza a quien entró después', async ({
    page,
  }) => {
    await mockLogout(page);
    const closed = watchClosed(page);
    await mockGoogleSignedIn(page, { claims: { sub: 'ana' } });
    const release = await hold(page, '**/functions/v1/api/sessions/google');
    await openLogin(page);
    await mockSignedIn(page, { sub: 'bea' }, { emailVerified: true });
    const asked = page.waitForRequest('**/functions/v1/api/sessions/google');
    await chooseAccount(page);
    await asked;
    await page.getByRole('link', { name: 'Crea una' }).click();
    await expect(page).toHaveURL('/register');
    await expect(question(page, 'Inicia sesión')).toBeHidden();
    await page.goBack();
    await expect(question(page, 'Inicia sesión')).toBeVisible();
    await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
    await signIn(page);
    await expect(page).toHaveURL('/');
    release();
    await expect.poll(() => closed).toEqual(['ana']);
    expect(await savedAccount(page)).toBe('bea');
    await expect(page).toHaveURL('/');
  });
});

test.describe('HU-CUE-005 · APK', () => {
  for (const [name, open, main] of [
    ['/login', openLogin, loginButton],
    ['/register', openRegister, nextButton],
  ] as const) {
    test(`HU-CUE-005 · en el APK no está el botón de Google: ${name}`, async ({ page }) => {
      await page.addInitScript(() => {
        Object.assign(window, { CapacitorCustomPlatform: { name: 'android', plugins: {} } });
      });
      const asked: string[] = [];
      page.on('request', (request) => asked.push(request.url()));
      await open(page);
      await expect(main(page)).toBeVisible();
      await page.waitForTimeout(300);
      await expect(googleSlot(page)).toHaveCount(0);
      expect(asked).not.toContain(GOOGLE_SCRIPT);
    });
  }
});
