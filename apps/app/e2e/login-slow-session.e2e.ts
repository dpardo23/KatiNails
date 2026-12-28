import type { Page } from '@playwright/test';
import { loginButton, mockSignedIn, openLogin, signIn } from './support/login.ts';
import { expect, REQUEST_ID, SESSION_KEY, test } from './support/register.ts';

test.describe('HU-CUE-003 · Error inesperado: abrir la sesión tarda demasiado', () => {
  const USER = '**/auth/v1/user';
  const savedToken = (page: Page) =>
    page.evaluate((key) => {
      const saved = sessionStorage.getItem(key) ?? localStorage.getItem(key);
      return saved && (JSON.parse(saved) as { access_token: string }).access_token;
    }, SESSION_KEY);

  /** Entra, espera 10 s sin respuesta y devuelve cómo responder tarde a ese primer intento. */
  async function signInTooSlow(page: Page) {
    await page.clock.install();
    await openLogin(page);
    interface Reply {
      status: number;
      json: unknown;
    }
    let answer: (reply: Reply) => void = () => undefined;
    const reply = new Promise<Reply>((resolve) => (answer = resolve));
    await page.route(
      USER,
      async (route) => {
        await route.fulfill({
          ...(await reply),
          headers: { 'access-control-allow-origin': '*' },
        });
      },
      { times: 1 },
    );
    const asked = page.waitForRequest(USER);
    await signIn(page);
    await asked;
    await page.clock.runFor(10_000);
    await expect(page.getByRole('alert')).toHaveText(
      `No pudimos iniciar tu sesión. Intenta de nuevo. Código: ${REQUEST_ID}`,
    );
    await expect(loginButton(page)).toBeEnabled();
    return async (status: number, json: unknown) => {
      const answered = page.waitForResponse(USER);
      answer({ status, json });
      const response = await answered;
      expect(response.status()).toBe(status);
      await response.finished();
      await page.clock.runFor(1000);
    };
  }

  test('HU-CUE-003 · la respuesta que llega tarde no abre la sesión', async ({ page }) => {
    const answerLate = await signInTooSlow(page);
    await answerLate(200, { id: 'u1' });
    expect(await savedToken(page)).toBeNull();
    await expect(page).toHaveURL('/login');
  });

  for (const [name, status, body] of [
    ['correcta', 200, { id: 'u1' }],
    ['de sesión cerrada', 403, { error_code: 'session_not_found', msg: 'x' }],
  ] as const) {
    test(`HU-CUE-003 · una respuesta tardía ${name} no cambia la del segundo intento`, async ({
      page,
    }) => {
      const answerLate = await signInTooSlow(page);
      await mockSignedIn(page, { sub: 'u2' });
      await loginButton(page).click();
      await expect(page).toHaveURL('/');
      const token = await savedToken(page);
      expect(token).not.toBeNull();
      await answerLate(status, body);
      expect(await savedToken(page)).toBe(token);
    });
  }
});
