import type { Page } from '@playwright/test';
import {
  boxOf,
  doubleText,
  expectNoAxeProblems,
  extraWidth,
  settled,
  shortTargets,
} from './support/layout.ts';
import { loginButton, mockSignInError, signIn } from './support/login.ts';
import {
  expect,
  fakeJwt,
  mockApi,
  question,
  SESSION_KEY,
  signedIn,
  storeSession,
  test,
} from './support/register.ts';
import { seenTexts, watchTexts } from './support/seen-texts.ts';
import {
  AUTH_LOGOUT,
  AUTH_TOKEN,
  kept,
  loggedOut,
  logoutButton,
  mockLogout,
} from './support/session.ts';
import { dialog, notice, openDialog, openSignedIn } from './support/verify-email.ts';

// cspell:ignore networkidle

const LOGIN_FOR_PROFILE = `/login?returnTo=${encodeURIComponent('/profile')}`;

test.beforeEach(async ({ page }) => {
  await mockLogout(page);
});

/** "/login" con el teléfono limpio. */
async function expectLoggedOut(page: Page) {
  await expect(page).toHaveURL('/login');
  await expect(question(page, 'Inicia sesión')).toBeFocused();
  await expect(loggedOut(page)).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  expect(await kept(page)).toEqual({ session: null, draft: null, accountLocale: null });
}

test('HU-CUE-004 · Cerrar sesión desde el perfil', async ({ page }) => {
  await openSignedIn(page, '/profile');
  await expect(page).toHaveTitle('Perfil en Katinails');
  await expect(notice(page)).toBeVisible();
  const revoked = page.waitForRequest(
    (request) => request.url().includes('/logout') && request.method() === 'POST',
  );
  await logoutButton(page).click();
  await expectLoggedOut(page);
  await expect(question(page, 'Inicia sesión')).toHaveAccessibleDescription('Cerraste tu sesión');
  // Solo la sesión de este teléfono, con el token que había.
  const request = await revoked;
  expect(new URL(request.url()).searchParams.get('scope')).toBe('local');
  expect(request.headers()['authorization']).toMatch(/^Bearer .+\..+\..+$/);

  await page.reload();
  await expect(question(page, 'Inicia sesión')).toBeVisible();
  await expect(loggedOut(page)).toHaveCount(0);
});

test('HU-CUE-004 · El aviso de salida no vuelve después de un intento fallido', async ({
  page,
}) => {
  await openSignedIn(page, '/profile');
  await logoutButton(page).click();
  await expect(loggedOut(page)).toBeVisible();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  await mockSignInError(page, 401, 'invalid_credentials');
  await signIn(page);
  await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos');
  await loginButton(page).click();
  await expect(page.locator('#password-error')).not.toBeEmpty();
  await expect(loggedOut(page)).toHaveCount(0);
});

test('HU-CUE-004 · Atrás después de cerrar sesión', async ({ page }) => {
  await openSignedIn(page, '/profile');
  await logoutButton(page).click();
  await expectLoggedOut(page);
  await page.goBack();
  await expect(page).toHaveURL(LOGIN_FOR_PROFILE);
  await expect(question(page, 'Inicia sesión')).toBeVisible();
  await expect(question(page, 'Perfil')).toHaveCount(0);
});

test('HU-CUE-004 · Atrás desde la caché del navegador', async ({ page }) => {
  await openSignedIn(page, '/profile');
  // Lo que hace el navegador: guarda la página al salir y la devuelve al volver.
  const seen = await page.evaluate((key) => {
    const { style } = document.documentElement;
    dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    const saved = style.visibility;
    localStorage.removeItem(key);
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    return [saved, style.visibility];
  }, SESSION_KEY);
  expect(seen).toEqual(['hidden', 'hidden']);
  await expect(page).toHaveURL(LOGIN_FOR_PROFILE);
  await expect(question(page, 'Inicia sesión')).toBeVisible();
});

test('HU-CUE-004 · Desde la caché del navegador con la sesión abierta, la página sigue', async ({
  page,
}) => {
  await openSignedIn(page, '/profile');
  await page.evaluate(() => {
    dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect(question(page, 'Perfil')).toBeVisible();
});

test('HU-CUE-004 · Cerrar sesión sin conexión', async ({ page, context }) => {
  await openSignedIn(page, '/profile');
  // La pantalla de entrada ya se descargó.
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await logoutButton(page).click();
  await expectLoggedOut(page);
});

for (const [name, answer] of [
  ['no responde', { abort: true }],
  ['falla', { abort: false }],
] as const) {
  test(`HU-CUE-004 · Cerrar sesión cuando el servidor ${name}`, async ({ page }) => {
    await page.unroute(AUTH_LOGOUT);
    await page.route(AUTH_LOGOUT, (route) =>
      answer.abort ? route.abort() : route.fulfill({ status: 500, body: '' }),
    );
    await openSignedIn(page, '/profile');
    await logoutButton(page).click();
    await expectLoggedOut(page);
  });
}

test('HU-CUE-004 · Cerrar sesión con el token vencido y sin poder renovarlo', async ({ page }) => {
  await page.route(AUTH_TOKEN, (route) => route.abort());
  await storeSession(page, {}, -60);
  await page.goto('/profile');
  // La renovación sigue intentando: cerrar sesión no la espera.
  await logoutButton(page).click();
  await expectLoggedOut(page);
});

test('HU-CUE-004 · Con el token vencido y con red, la sesión también se revoca', async ({
  page,
}) => {
  const renewed = fakeJwt({ jti: 'renovado' });
  await page.route(AUTH_TOKEN, (route) => route.abort());
  await storeSession(page, {}, -60);
  await page.goto('/profile');
  await expect(logoutButton(page)).toBeVisible();
  await mockApi(page, 200, { ...signedIn().session, access_token: renewed }, AUTH_TOKEN);
  // El servidor solo acepta el token nuevo.
  await page.route(AUTH_LOGOUT, (route) =>
    route.request().method() === 'POST' &&
    route.request().headers()['authorization'] !== `Bearer ${renewed}`
      ? route.fulfill({
          status: 403,
          headers: { 'access-control-allow-origin': '*' },
          json: { error_code: 'bad_jwt', msg: 'x' },
        })
      : route.fallback(),
  );
  const revoked = page.waitForResponse(
    (response) =>
      response.url().includes('/logout?scope=local') &&
      response.request().method() === 'POST' &&
      response.ok(),
  );
  await logoutButton(page).click();
  await expectLoggedOut(page);
  await revoked;
  expect((await kept(page)).session).toBeNull();
});

test('HU-CUE-004 · Al salir no se pasa a la cuenta que otra persona dejó guardada', async ({
  page,
}) => {
  await storeSession(page, { sub: 'bea' });
  await page.evaluate(
    ([key, token]) => {
      const bea = JSON.parse(localStorage.getItem(key) ?? '') as object;
      sessionStorage.setItem(key, JSON.stringify({ ...bea, access_token: token }));
    },
    [SESSION_KEY, fakeJwt({ sub: 'ana' })] as const,
  );
  await page.goto('/profile');
  await logoutButton(page).click();
  await expect(page).toHaveURL('/login');
  await expect(loggedOut(page)).toBeVisible();
  await page.goto('/profile');
  await expect(page).toHaveURL(LOGIN_FOR_PROFILE);
  // La de la otra persona sigue guardada para sus pestañas.
  expect(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY)).not.toBeNull();
});

test.describe('HU-CUE-004 · Otra pestaña cambia la sesión', () => {
  /** Cambia lo guardado desde otra pestaña, sin la app. */
  async function changeElsewhere(page: Page, token: string | null) {
    const other = await page.context().newPage();
    await other.route('**/en-blanco', (route) =>
      route.fulfill({ contentType: 'text/html', body: '' }),
    );
    await other.goto('/en-blanco');
    await other.evaluate(
      ([key, access]) => {
        const saved = JSON.parse(localStorage.getItem(key) ?? '') as object;
        if (access === null) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify({ ...saved, access_token: access }));
      },
      [SESSION_KEY, token] as const,
    );
    await other.close();
  }

  test('HU-CUE-004 · con otra cuenta, el aviso y el correo son los de ella', async ({ page }) => {
    await page.route('**/rest/v1/profile_contacts*', async (route) => {
      const token = route.request().headers()['authorization']?.split('.')[1] ?? '';
      const claims = Buffer.from(token, 'base64url').toString();
      await route.fulfill({
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*, authorization',
        },
        json: [
          {
            email: claims.includes('bea') ? 'bea@correo.com' : 'ana@correo.com',
            email_verified_at: null,
          },
        ],
      });
    });
    await openSignedIn(page);
    await openDialog(page);
    await expect(dialog(page)).toContainText('ana@correo.com');
    await changeElsewhere(page, fakeJwt({ sub: 'bea' }));
    await expect(dialog(page)).toHaveCount(0);
    await openDialog(page);
    await expect(dialog(page)).toContainText('bea@correo.com');
  });

  test('HU-CUE-004 · si se cerró, esta deja de mostrar la cuenta', async ({ page }) => {
    await openSignedIn(page, '/profile');
    await changeElsewhere(page, null);
    await expect(page).toHaveURL(LOGIN_FOR_PROFILE);
    await expect(question(page, 'Perfil')).toHaveCount(0);
  });
});

test('HU-CUE-004 · Sin sesión, el perfil lleva a /login', async ({ page }) => {
  await watchTexts(page);
  await page.goto('/profile');
  await expect(page).toHaveURL(LOGIN_FOR_PROFILE);
  expect(await seenTexts(page)).not.toContain('Perfil');
});

test.describe('HU-CUE-004 · Sin sesión vuelve a mandar el navegador', () => {
  test.use({ locale: 'en-US', accountLocale: 'es' });

  test('HU-CUE-004 · la cuenta está en español y el navegador en inglés', async ({ page }) => {
    await openSignedIn(page, '/profile');
    await expect(question(page, 'Perfil')).toBeVisible();
    await logoutButton(page).click();
    await expect(question(page, 'Sign in')).toBeVisible();
    await expect(page.getByText('You signed out', { exact: true })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});

test('HU-CUE-004 · Con letra al 200 % el aviso de abajo no tapa "Cerrar sesión" al final', async ({
  page,
}) => {
  await page.setViewportSize({ width: 392, height: 776 });
  await openSignedIn(page, '/profile');
  await expect(notice(page)).toBeVisible();
  await doubleText(page);
  await page.evaluate(() => {
    scrollTo(0, document.documentElement.scrollHeight);
  });
  await settled(page);
  const { y, height } = await boxOf(logoutButton(page));
  expect(y).toBeGreaterThanOrEqual(0);
  expect(y + height).toBeLessThanOrEqual((await boxOf(notice(page))).y);
});

for (const [width, height, isDouble] of [
  [320, 568, false],
  [375, 667, false],
  [392, 800, true],
  [820, 1180, false],
  [1180, 820, false],
  [1440, 900, false],
] as const) {
  const size = `${String(width)} × ${String(height)}${isDouble ? ' con letra al 200 %' : ''}`;

  test(`HU-CUE-004 · Diseño en el teléfono: perfil y salida a ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openSignedIn(page, '/profile');
    await expect(notice(page)).toBeVisible();
    if (isDouble) await doubleText(page);

    const expectFits = async () => {
      await settled(page);
      expect(await extraWidth(page)).toBeLessThanOrEqual(0);
      expect(await page.evaluate(shortTargets)).toEqual([]);
      await expectNoAxeProblems(page);
    };
    await expectFits();
    expect((await boxOf(logoutButton(page))).height).toBeGreaterThanOrEqual(44);
    await expect(logoutButton(page)).toHaveClass(/button-secondary/);
    await expect(page.locator('.button-primary')).toHaveCount(0);

    await logoutButton(page).click();
    await expect(loggedOut(page)).toBeVisible();
    await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
    await expectFits();
  });
}
