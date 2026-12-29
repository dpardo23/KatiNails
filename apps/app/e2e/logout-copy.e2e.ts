import type { Page } from '@playwright/test';
import { expect, fakeJwt, question, SESSION_KEY, storeSession, test } from './support/register.ts';
import { kept, loggedOut, logoutButton, mockLogout } from './support/session.ts';

test.describe('HU-CUE-004 · Pestaña duplicada, sin mantener la sesión', () => {
  /** Dos pestañas, cada una con su sesión guardada en ella. */
  async function openCopy(page: Page, own: string, copied: string) {
    // Lo simulado vale solo para la primera página: la copia no sale a la red.
    await page.context().route(
      (url) => url.origin !== new URL(page.url()).origin,
      (route) => route.abort(),
    );
    await mockLogout(page);
    await storeSession(page);
    const copy = await page.context().newPage();
    await copy.route('**/en-blanco', (route) =>
      route.fulfill({ contentType: 'text/html', body: '' }),
    );
    await copy.goto('/en-blanco');
    const session = await page.evaluate((key) => {
      const saved = localStorage.getItem(key) ?? '';
      localStorage.removeItem(key);
      return JSON.parse(saved) as object;
    }, SESSION_KEY);
    for (const [tab, id] of [
      [page, own],
      [copy, copied],
    ] as const) {
      const saved = { ...session, access_token: fakeJwt({ session_id: id }) };
      await tab.evaluate(
        ([key, value]) => {
          sessionStorage.setItem(key, value);
        },
        [SESSION_KEY, JSON.stringify(saved)] as const,
      );
      await tab.goto('/profile');
      await expect(question(tab, 'Perfil')).toBeVisible();
    }
    return copy;
  }

  test('HU-CUE-004 · al salir en una, la copia también sale', async ({ page }) => {
    const copy = await openCopy(page, 's1', 's1');
    await logoutButton(page).click();
    await expect(copy).toHaveURL(`/login?returnTo=${encodeURIComponent('/profile')}`);
    await expect(question(copy, 'Perfil')).toHaveCount(0);
    await expect(copy.getByText('Tu sesión venció')).toHaveCount(0);
    expect((await kept(copy)).session).toBeNull();
    // La que cerró sigue en su pantalla, con su aviso.
    await expect(loggedOut(page)).toBeVisible();
    await expect(page).toHaveURL('/login');
  });

  test('HU-CUE-004 · con otra sesión, la otra pestaña sigue', async ({ page }) => {
    const other = await openCopy(page, 's1', 's2');
    await logoutButton(page).click();
    await expect(loggedOut(page)).toBeVisible();
    await other.waitForTimeout(500);
    await expect(question(other, 'Perfil')).toBeVisible();
    expect((await kept(other)).session).not.toBeNull();
  });
});
