import type { Browser, Page } from '@playwright/test';
import { expectNoAxeProblems, shortTargets } from './support/layout.ts';
import { loginButton, mockSignedIn, openLogin, signIn } from './support/login.ts';
import {
  expect,
  fakeJwt,
  field,
  hold,
  mockApi,
  question,
  SESSION_KEY,
  storeSession,
  test,
} from './support/register.ts';
import { seenTexts, watchTexts } from './support/seen-texts.ts';
import {
  CODE,
  codeError,
  codeField,
  mockVerifyError,
  notice as verifyNotice,
  openDialog,
  openSignedIn,
} from './support/verify-email.ts';

const CLIENT = { user_role: 'client', aal: 'aal1' };
const EMPLOYEE = { user_role: 'employee', aal: 'aal2' };
const ADMIN = { user_role: 'admin', aal: 'aal2' };
const DESIGN = '/?design=flores&step=5';
const AUTH_TOKEN = '**/auth/v1/token*';

const loginFor = (path: string) => `/login?returnTo=${encodeURIComponent(path)}`;
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

/** El formulario está a la vista y sirve para entrar. */
async function expectCanSignIn(page: Page, destination: string) {
  await expect(question(page, 'Inicia sesión')).toBeFocused();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  await mockSignedIn(page);
  await signIn(page);
  await expect(page).toHaveURL(destination);
}

test.describe('HU-CUE-003 · Con la sesión ya abierta', () => {
  for (const [name, claims, origin, destination] of [
    ['clienta', CLIENT, undefined, '/'],
    ['clienta con página de origen', CLIENT, DESIGN, DESIGN],
    ['clienta con otro sitio como origen', CLIENT, 'https://otro-sitio.com', '/'],
    ['clienta con el panel de otra', CLIENT, '/admin/today', '/'],
    ['empleada', EMPLOYEE, undefined, '/staff/today'],
    ['admin', ADMIN, DESIGN, '/admin/today'],
    ['empleada sin segundo factor', { ...EMPLOYEE, aal: 'aal1' }, '/staff/today', '/'],
  ] as const) {
    test(`HU-CUE-003 · /login no muestra el formulario: ${name}`, async ({ page }) => {
      await watchTexts(page);
      await storeSession(page, claims);
      await page.goto(origin ? loginFor(origin) : '/login');
      await expect(page).toHaveURL(destination);
      await expect(heading(page)).toBeFocused();
      await page.waitForTimeout(300);
      await expect(page).toHaveURL(destination);
      expect(await seenTexts(page)).not.toContain('Inicia sesión');
      await page.goBack();
      await expect(page).toHaveURL('/en-blanco');
    });
  }

  for (const [name, claims] of [
    ['sin rol', { user_role: undefined }],
    ['con un rol técnico', { user_role: 'backup', aal: 'aal2' }],
  ] as const) {
    test(`HU-CUE-003 · Una sesión guardada ${name} deja entrar`, async ({ page }) => {
      await page.route('**/auth/v1/logout*', (route) => route.abort());
      await storeSession(page, claims);
      await page.goto('/login');
      await expectCanSignIn(page, '/');
      await expect(verifyNotice(page)).toBeVisible();
    });
  }

  test('HU-CUE-003 · Una sesión guardada ilegible deja entrar', async ({ page }) => {
    await storeSession(page);
    await page.evaluate((key) => {
      localStorage.setItem(key, '{');
    }, SESSION_KEY);
    await page.goto('/login');
    await expectCanSignIn(page, '/');
  });
});

test.describe('HU-CUE-003 · Con la sesión guardada ya vencida', () => {
  test('HU-CUE-003 · si el servidor ya no la acepta, deja entrar', async ({ page }) => {
    await mockApi(page, 400, { error_code: 'refresh_token_not_found', msg: 'x' }, AUTH_TOKEN);
    await storeSession(page, CLIENT, -60);
    await page.goto(loginFor(DESIGN));
    await expectCanSignIn(page, DESIGN);
  });

  test('HU-CUE-003 · si la red falla al renovarla, muestra el formulario y deja entrar', async ({
    page,
  }) => {
    await page.route(AUTH_TOKEN, (route) => route.abort());
    await storeSession(page, CLIENT, -60);
    await page.goto(loginFor(DESIGN));
    // No espera los reintentos, que siguen por medio minuto.
    await expect(question(page, 'Inicia sesión')).toBeVisible({ timeout: 6000 });
    // Vuelve la red, y el servidor ya no acepta esa sesión.
    await mockApi(page, 400, { error_code: 'refresh_token_not_found', msg: 'x' }, AUTH_TOKEN);
    await mockSignedIn(page);
    await signIn(page);
    await expect(page).toHaveURL(DESIGN, { timeout: 15_000 });
  });

  test('HU-CUE-003 · si se renueva, no muestra el formulario', async ({ page }) => {
    await watchTexts(page);
    const session = {
      access_token: fakeJwt(EMPLOYEE),
      refresh_token: 'otro',
      expires_in: 3600,
      token_type: 'bearer',
      user: { id: 'u1', aud: 'authenticated' },
    };
    await mockApi(page, 200, session, AUTH_TOKEN);
    await storeSession(page, EMPLOYEE, -60);
    await page.goto('/login');
    await expect(page).toHaveURL('/staff/today');
    await expect(question(page, 'Hoy')).toBeFocused();
    expect(await seenTexts(page)).not.toContain('Inicia sesión');
  });
});

test.describe('HU-CUE-003 · Sin sesión en una ruta del personal', () => {
  for (const path of [
    '/staff',
    '/staff/today',
    '/staff/no-existe?day=2',
    '/admin',
    '/admin/today',
    '/admin/no-existe',
  ]) {
    test(`HU-CUE-003 · ${path} lleva a /login`, async ({ page }) => {
      await watchTexts(page);
      await page.goto(path);
      await expect(question(page, 'Inicia sesión')).toBeFocused();
      const { pathname, searchParams } = new URL(page.url());
      expect([pathname, searchParams.get('returnTo')]).toEqual(['/login', path]);
      expect(await seenTexts(page)).not.toMatch(/Hoy|Not Found/);
    });
  }

  for (const [name, claims, destination] of [
    ['La empleada entra y llega a su panel', EMPLOYEE, '/staff/today'],
    ['La clienta termina en su inicio', CLIENT, '/'],
  ] as const) {
    test(`HU-CUE-003 · ${name}, y "Atrás" no vuelve al formulario`, async ({ page }) => {
      await page.goto('/privacy');
      await page.goto('/staff/today');
      await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
      await mockSignedIn(page, claims);
      await signIn(page);
      await expect(page).toHaveURL(destination);
      await expect(heading(page)).toBeFocused();
      await page.waitForTimeout(300);
      await expect(page).toHaveURL(destination);
      await page.goBack();
      await expect(page).toHaveURL('/privacy');
    });
  }
});

test.describe('HU-CUE-003 · La sesión terminó al verificar el correo', () => {
  test.beforeEach(async ({ page }) => {
    // La sesión sigue guardada y sin vencer: solo el servidor sabe que terminó.
    await mockVerifyError(page, 401, 'unauthorized');
  });

  async function signInAgain(page: Page) {
    await expect(codeError(page)).toHaveText(
      'Tu sesión terminó. Inicia sesión otra vez para verificar tu correo',
    );
    await expectNoAxeProblems(page);
    expect(await page.evaluate(shortTargets)).toEqual([]);
    await codeError(page).getByRole('link', { name: 'Inicia sesión' }).click();
    await expect(page).toHaveURL(loginFor(DESIGN));
    await expect(question(page, 'Inicia sesión')).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(verifyNotice(page)).toHaveCount(0);
    await expect(field(page, 'Correo')).toHaveValue('ana@correo.com');
    await expectCanSignIn(page, DESIGN);
    await expect(verifyNotice(page)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL('/en-blanco');
  }

  test('HU-CUE-003 · desde el diálogo', async ({ page }) => {
    await storeSession(page);
    await page.goto(DESIGN);
    await openDialog(page);
    await codeField(page).pressSequentially(CODE);
    await signInAgain(page);
  });

  test('HU-CUE-003 · en otra pestaña, esta queda como estaba', async ({ page, context }) => {
    // Lo simulado vale solo para esta página: la otra pestaña no sale a la red.
    await context.route(
      (url) => url.origin !== new URL(page.url()).origin,
      (route) => route.abort(),
    );
    await storeSession(page);
    await page.goto(DESIGN);
    await openDialog(page);
    await codeField(page).pressSequentially(CODE);
    const link = codeError(page).getByRole('link', { name: 'Inicia sesión' });
    const opened = context.waitForEvent('page');
    await link.click({ modifiers: ['ControlOrMeta'] });
    await (await opened).close();
    await expect(page.getByRole('dialog')).toBeVisible();
    await signInAgain(page);
  });

  test('HU-CUE-003 · desde la pantalla del código', async ({ page }) => {
    await storeSession(page);
    await page.goto(`/verify-email?returnTo=${encodeURIComponent(DESIGN)}`);
    await expect(page.getByText('ana@correo.com')).toBeVisible();
    await codeField(page).pressSequentially(CODE);
    await signInAgain(page);
  });

  test('HU-CUE-003 · también al abrir /login a mano', async ({ page }) => {
    await openSignedIn(page);
    await openDialog(page);
    await codeField(page).pressSequentially(CODE);
    await expect(codeError(page)).toContainText('Tu sesión terminó');
    await page.goto('/login');
    await expectCanSignIn(page, '/');
  });
});

/** Cierra el navegador y lo vuelve a abrir: queda solo lo que dura. */
async function reopen(page: Page, browser: Browser, path: string) {
  const storageState = await page.context().storageState();
  const { origin } = new URL(page.url());
  await page.close();
  const context = await browser.newContext({ storageState });
  // Los servicios de afuera no están simulados aquí, y no hacen falta.
  await context.route(
    (url) => url.origin !== origin,
    (route) => route.abort(),
  );
  const reopened = await context.newPage();
  await reopened.goto(path);
  return { reopened, stored: JSON.stringify(storageState) };
}

test.describe('HU-CUE-003 · Sesión sin "mantener" al cerrar el navegador', () => {
  for (const [name, claims] of [
    ['la clienta', CLIENT],
    ['la empleada', EMPLOYEE],
  ] as const) {
    test(`HU-CUE-003 · sin marcar, ${name} tiene que entrar otra vez`, async ({
      page,
      browser,
    }) => {
      await openLogin(page);
      await mockSignedIn(page, claims);
      await signIn(page);
      await expect(page).not.toHaveURL('/login');
      const { reopened, stored } = await reopen(page, browser, '/staff/today');
      expect(stored).not.toContain(SESSION_KEY);
      await expect(reopened).toHaveURL(loginFor('/staff/today'));
      await expect(question(reopened, 'Inicia sesión')).toBeVisible();
      await reopened.context().close();
    });
  }

  test('HU-CUE-003 · marcada, la sesión sigue abierta', async ({ page, browser }) => {
    await openLogin(page);
    await mockSignedIn(page, EMPLOYEE);
    await page.getByRole('checkbox', { name: 'Mantener sesión iniciada' }).check();
    await signIn(page);
    await expect(page).toHaveURL('/staff/today');
    const { reopened, stored } = await reopen(page, browser, '/staff/today');
    expect(stored).toContain(SESSION_KEY);
    await expect(question(reopened, 'Hoy')).toBeVisible();
    await expect(reopened).toHaveURL('/staff/today');
    await reopened.context().close();
  });
});

test('HU-CUE-003 · El aviso del correo no aparece antes de salir del formulario', async ({
  page,
}) => {
  await openLogin(page);
  const release = await hold(page, '**/rest/v1/profiles*');
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Entrando…' })).toBeDisabled();
  await page.waitForTimeout(500);
  await expect(verifyNotice(page)).toHaveCount(0);
  // Si el idioma de la cuenta no llega, no detiene a nadie.
  await expect(page).toHaveURL('/', { timeout: 4000 });
  await expect(loginButton(page)).toHaveCount(0);
  release();
});
