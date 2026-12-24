import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import {
  ACCOUNT_ID,
  expect,
  fakeJwt,
  fillForm,
  hold,
  mockCreated,
  openRegister,
  REQUEST_ID,
  submitButton,
  test,
} from './support/register.ts';

const SESSION_KEY = 'katinails.session';
const MESSAGE = 'No pudimos abrir tu cuenta. Escríbenos por WhatsApp. Código: ';
const AUTH_LOGOUT = '**/auth/v1/logout*';
const AUTH_TOKEN = '**/auth/v1/token*';

/** Deja una sesión guardada, como si la persona volviera a abrir la app. */
async function storeSession(page: Page, claims: Record<string, unknown>, expiresIn = 3600) {
  const expiresAt = Math.floor(Date.now() / 1000) + expiresIn;
  const session = {
    access_token: fakeJwt({ exp: expiresAt, ...claims }),
    refresh_token: 'refresco',
    expires_in: 3600,
    expires_at: expiresAt,
    token_type: 'bearer',
    user: { id: ACCOUNT_ID, aud: 'authenticated', email: 'ana@correo.com' },
  };
  // Se guarda una vez, desde una página sin la app: así se ve si la app la borra.
  await page.route('**/en-blanco', (route) =>
    route.fulfill({ contentType: 'text/html', body: '' }),
  );
  await page.goto('/en-blanco');
  await page.evaluate(
    ([key, value]) => {
      localStorage.setItem(key, value);
    },
    [SESSION_KEY, JSON.stringify(session)] as const,
  );
}

const storedSession = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key) ?? sessionStorage.getItem(key), SESSION_KEY);

const alertOf = (page: Page) => page.getByRole('alert');
const verifyNotice = (page: Page) =>
  page.getByRole('complementary', { name: 'Verificación del correo' });

async function expectClosed(page: Page, code: string) {
  await expect(alertOf(page)).toHaveText(MESSAGE + code);
  await expect(verifyNotice(page)).toBeHidden();
  expect(await storedSession(page)).toBeNull();
}

test.beforeEach(async ({ page }) => {
  await page.route(AUTH_LOGOUT, (route) =>
    route.fulfill({
      status: route.request().method() === 'OPTIONS' ? 200 : 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*, authorization',
      },
    }),
  );
});

for (const [name, role] of [
  ['sin rol', undefined],
  ['con el rol backup', 'backup'],
] as const) {
  test(`HU-GEN-001 · Sesión sin rol válido: guardada ${name}`, async ({ page }) => {
    await storeSession(page, { user_role: role });
    const logout = page.waitForRequest(
      (request) => request.url().includes('/logout') && request.method() === 'POST',
    );
    await page.goto('/');
    await expectClosed(page, ACCOUNT_ID);
    // Solo la sesión de este dispositivo.
    expect(new URL((await logout).url()).searchParams.get('scope')).toBe('local');
  });
}

test('HU-GEN-001 · Sesión sin rol válido: el aviso sigue al volver de escribir a soporte', async ({
  page,
}) => {
  await page.clock.install();
  await storeSession(page, { user_role: undefined });
  await page.goto('/');
  await expectClosed(page, ACCOUNT_ID);
  await page.clock.fastForward('10:00');
  await page.evaluate(() => {
    window.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(1000);
  await expectClosed(page, ACCOUNT_ID);
});

test('HU-GEN-001 · Sesión sin rol válido: sin conexión se lee del token guardado', async ({
  page,
}) => {
  await storeSession(page, { user_role: undefined });
  await page.route(/\/(auth|rest)\/v1\//, (route) => route.abort());
  await page.goto('/');
  await expectClosed(page, ACCOUNT_ID);
});

test('HU-GEN-001 · Una falla de red al renovar la sesión no la cierra', async ({ page }) => {
  await storeSession(page, { user_role: undefined }, -60);
  await page.route(AUTH_TOKEN, (route) => route.abort());
  const renewal = page.waitForRequest(AUTH_TOKEN);
  await page.goto('/');
  await renewal;
  await page.waitForTimeout(1000);
  await expect(alertOf(page)).toBeHidden();
  expect(await storedSession(page)).not.toBeNull();
});

test('HU-GEN-001 · Sesión sin rol válido: recién registrada', async ({ page }) => {
  await mockCreated(page, { user_role: undefined });
  await openRegister(page);
  await fillForm(page);
  await submitButton(page).click();
  await expect(page).toHaveURL('/');
  await expectClosed(page, REQUEST_ID);
});

test('HU-GEN-001 · Una consulta anterior que llega tarde no pisa el aviso', async ({ page }) => {
  const contacts = '**/rest/v1/profile_contacts*';
  await storeSession(page, { user_role: 'client' });
  const release = await hold(page, contacts);
  await mockCreated(page, { user_role: undefined });
  const asked = page.waitForRequest(contacts);
  await openRegister(page);
  await asked;
  await fillForm(page);
  await submitButton(page).click();
  await expectClosed(page, REQUEST_ID);
  const answered = page.waitForResponse(
    (response) =>
      response.url().includes('/profile_contacts') && response.request().method() === 'GET',
  );
  release();
  await (await answered).finished();
  await page.waitForTimeout(300);
  await expectClosed(page, REQUEST_ID);
});

test('HU-GEN-001 · Una sesión con rol no muestra el aviso', async ({ page }) => {
  await storeSession(page, { user_role: 'client' });
  await page.goto('/');
  await expect(verifyNotice(page)).toBeVisible();
  await expect(alertOf(page)).toBeHidden();
  expect(await storedSession(page)).not.toBeNull();
});

for (const [width, height] of [
  [375, 667],
  [820, 1180],
  [1180, 820],
  [1440, 900],
] as const) {
  for (const path of ['/', '/register']) {
    test(`HU-GEN-001 · Aviso sin rol en ${path} a ${String(width)} × ${String(height)}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await storeSession(page, { user_role: undefined });
      await page.goto(path);
      await expectClosed(page, ACCOUNT_ID);
      const box = await alertOf(page).boundingBox();
      expect(box?.x).toBeGreaterThanOrEqual(16);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(Math.min(width - 16, 720));
      const extra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(extra).toBe(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id }) => id)).toEqual([]);
    });
  }
}
