import type { Page } from '@playwright/test';
import { mockSignedIn, mockSignInError, signIn } from './support/login.ts';
import {
  expect,
  fakeJwt,
  field,
  mockApi,
  PASSWORD,
  question,
  REQUEST_ID,
  SESSION_KEY,
  signedIn,
  storeSession,
  test,
} from './support/register.ts';
import {
  AUTH_TOKEN,
  DESIGN,
  expireWhileSending,
  expiredDialog,
  kept,
  LOGIN_FOR_DESIGN,
  mockLogout,
  mockRenewalRejected,
  signInFromDialog,
} from './support/session.ts';
import {
  CODE,
  codeError,
  codeField,
  mockVerified,
  mockResendError,
  mockResent,
  mockVerifyError,
  notice,
  openDialog,
  openSignedIn,
  resendButton,
  success,
  VERIFY,
  verifyButton,
  watch,
} from './support/verify-email.ts';

test.describe('HU-CUE-004 · Sesión vencida en medio de una acción', () => {
  for (const error of ['session_expired', 'unauthorized']) {
    test(`HU-CUE-004 · con ${error}, al entrar lo escrito se envía`, async ({ page }) => {
      const sent = watch(page, '/email-verifications');
      await expireWhileSending(page, error);
      await expect(expiredDialog(page)).toContainText(
        'Entra de nuevo para seguir. No perderás lo que estabas haciendo',
      );
      // La misma pantalla, con lo escrito, sigue debajo.
      await expect(page).toHaveURL(DESIGN);
      await expect(page.locator('#code')).toHaveValue(CODE);
      await expect(expiredDialog(page).getByLabel('Correo', { exact: true })).toHaveValue(
        'ana@correo.com',
      );
      expect(await kept(page)).toMatchObject({
        session: null,
        draft: { accountId: 'u1', value: CODE },
      });

      await mockVerified(page);
      await signInFromDialog(page, PASSWORD);
      await expect(success(page)).toBeFocused();
      await expect(expiredDialog(page)).toHaveCount(0);
      await expect(page).toHaveURL(DESIGN);
      expect(sent.map(({ body }) => body)).toEqual([{ code: CODE }, { code: CODE }]);
      expect((await kept(page)).draft).toBeNull();
    });
  }

  test('HU-CUE-004 · también si el servidor rechaza renovar la sesión', async ({ page }) => {
    const sent = watch(page, '/email-verifications');
    await mockVerified(page);
    await mockSignedIn(page);
    await mockRenewalRejected(page);
    await openSignedIn(page);
    await openDialog(page);
    await page.evaluate((key) => {
      const saved = JSON.parse(localStorage.getItem(key) ?? '') as object;
      localStorage.setItem(key, JSON.stringify({ ...saved, expires_at: 1 }));
    }, SESSION_KEY);
    await codeField(page).pressSequentially(CODE);
    await expect(expiredDialog(page)).toBeVisible();
    expect(sent).toHaveLength(0);
    await signInFromDialog(page, PASSWORD);
    await expect(success(page)).toBeVisible();
    expect(sent).toHaveLength(1);
  });

  test('HU-CUE-004 · con el reloj atrasado se renueva sola y el envío sale', async ({ page }) => {
    const sent = watch(page, '/email-verifications');
    const renewed = fakeJwt({ jti: 'renovado' });
    await mockApi(page, 200, { ...signedIn().session, access_token: renewed }, AUTH_TOKEN);
    await mockVerified(page);
    // La sesión parece vigente, y la API dice una vez que venció.
    await page.route(
      VERIFY,
      (route) =>
        route.fulfill({
          status: 401,
          headers: { 'access-control-allow-origin': '*' },
          json: { error: 'session_expired', request_id: REQUEST_ID },
        }),
      { times: 1 },
    );
    await openSignedIn(page);
    await openDialog(page);
    await codeField(page).pressSequentially(CODE);
    await expect(success(page)).toBeVisible();
    await expect(expiredDialog(page)).toHaveCount(0);
    expect(sent).toHaveLength(2);
    expect(sent[1]?.headers['authorization']).toBe(`Bearer ${renewed}`);
    expect(sent[1]?.headers['idempotency-key']).toBe(sent[0]?.headers['idempotency-key']);
    expect((await kept(page)).session).toContain(renewed);
  });

  test('HU-CUE-004 · sin red para renovarla es una falla de conexión', async ({ page }) => {
    // Renovar sin red se reintenta hasta medio minuto.
    test.slow();
    const sent = watch(page, '/email-verifications');
    await page.route(AUTH_TOKEN, (route) => route.abort());
    await mockVerifyError(page, 401, 'session_expired');
    await openSignedIn(page);
    await openDialog(page);
    await codeField(page).pressSequentially(CODE);
    await expect(codeError(page)).not.toBeEmpty({ timeout: 45_000 });
    await expect(expiredDialog(page)).toHaveCount(0);
    await expect(codeField(page)).toHaveValue(CODE);
    const { session, draft } = await kept(page);
    expect(session).not.toBeNull();
    expect(draft).toBeNull();
    expect(sent).toHaveLength(1);
  });

  test('HU-CUE-004 · en la pantalla del código', async ({ page }) => {
    await mockRenewalRejected(page);
    await mockVerifyError(page, 401, 'session_expired');
    await mockSignedIn(page);
    await openSignedIn(page, `/verify-email?returnTo=${encodeURIComponent(DESIGN)}`);
    await expect(page.getByText('ana@correo.com')).toBeVisible();
    await codeField(page).pressSequentially(CODE);
    await expect(expiredDialog(page)).toBeVisible();
    await mockVerified(page);
    await signInFromDialog(page, PASSWORD);
    await expect(success(page)).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(DESIGN);
  });

  test('HU-CUE-004 · una contraseña incorrecta se dice en el diálogo, que sigue abierto', async ({
    page,
  }) => {
    await expireWhileSending(page);
    await mockSignInError(page, 401, 'invalid_credentials');
    await signInFromDialog(page, PASSWORD);
    await expect(expiredDialog(page).getByRole('alert')).toHaveText(
      'Correo o contraseña incorrectos',
    );
    await expect(expiredDialog(page).getByLabel('Contraseña', { exact: true })).toBeFocused();
  });
});

test('HU-CUE-004 · El borrador no pasa a otra cuenta', async ({ page }) => {
  const sent = watch(page, '/email-verifications');
  await expireWhileSending(page);
  await mockVerified(page);
  await mockSignedIn(page, { sub: 'bea' });
  const restarted = page.waitForEvent('load');
  await signInFromDialog(page, PASSWORD);
  await restarted;
  await expect(notice(page)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await kept(page)).draft).toBeNull();
  await openDialog(page);
  await expect(codeField(page)).toHaveValue('');
  expect(sent).toHaveLength(1);
});

test.describe('HU-CUE-004 · Cerrar el diálogo de sesión vencida', () => {
  async function leaveDialog(page: Page) {
    await expireWhileSending(page);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(LOGIN_FOR_DESIGN);
    await expect(question(page, 'Inicia sesión')).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    await expect(field(page, 'Correo')).toHaveValue('ana@correo.com');
    await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
    expect(await kept(page)).toMatchObject({ session: null, draft: { value: CODE } });
  }

  test('HU-CUE-004 · lo escrito espera a la misma cuenta', async ({ page }) => {
    await leaveDialog(page);
    await signIn(page);
    await expect(page).toHaveURL(DESIGN);
    await openDialog(page);
    await expect(codeField(page)).toHaveValue(CODE);
    expect((await kept(page)).draft).toBeNull();
    await mockVerified(page);
    await verifyButton(page).click();
    await expect(success(page)).toBeVisible();
  });

  test('HU-CUE-004 · si en /login entra otra cuenta, se descarta', async ({ page }) => {
    await leaveDialog(page);
    await mockSignedIn(page, { sub: 'bea' });
    await signIn(page);
    await expect(page).toHaveURL(DESIGN);
    expect((await kept(page)).draft).toBeNull();
    await openDialog(page);
    await expect(codeField(page)).toHaveValue('');
  });

  test('HU-CUE-004 · "Más tarde" hace lo mismo', async ({ page }) => {
    await expireWhileSending(page);
    await expiredDialog(page).getByRole('button', { name: 'Más tarde' }).click();
    await expect(page).toHaveURL(LOGIN_FOR_DESIGN);
    await page.goBack();
    await expect(page).toHaveURL('/en-blanco');
  });
});

test.describe('HU-CUE-004 · La sesión vence al pedir otro código, con uno a medias', () => {
  test.beforeEach(async ({ page }) => {
    await mockRenewalRejected(page);
    await mockResendError(page, 401, 'session_expired');
    await mockSignedIn(page);
    await openSignedIn(page, DESIGN);
    await openDialog(page);
    await codeField(page).pressSequentially('482');
    await resendButton(page).click();
    await expect(expiredDialog(page).getByText('Comprobación de seguridad lista')).toBeVisible();
  });

  test('HU-CUE-004 · al volver a entrar, lo escrito sigue', async ({ page }) => {
    await expiredDialog(page).getByRole('button', { name: 'Más tarde' }).click();
    await expect(page).toHaveURL(LOGIN_FOR_DESIGN);
    await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
    await signIn(page);
    await expect(page).toHaveURL(DESIGN);
    await openDialog(page);
    await expect(codeField(page)).toHaveValue('482');
  });

  test('HU-CUE-004 · si el código nuevo sale, lo de antes no vuelve', async ({ page }) => {
    await mockResent(page);
    await signInFromDialog(page, PASSWORD);
    await expect(resendButton(page)).toHaveText(/en \d+ s/);
    await expect(codeField(page)).toHaveValue('');
    expect((await kept(page)).draft).toBeNull();
  });
});

test('HU-CUE-004 · Si desde el diálogo entra una cuenta sin rol, el inicio lo explica', async ({
  page,
}) => {
  await mockLogout(page);
  await expireWhileSending(page);
  await mockSignedIn(page, { user_role: undefined });
  await signInFromDialog(page, PASSWORD);
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('alert')).toContainText('No pudimos abrir tu cuenta');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await kept(page)).session).toBeNull();
});

test('HU-CUE-004 · Si el diálogo no se descarga, se entra desde /login', async ({ page }) => {
  await page.route('**/assets/screens-*.js', (route) => route.abort(), { times: 1 });
  await mockRenewalRejected(page);
  await mockVerifyError(page, 401, 'session_expired');
  await openSignedIn(page, DESIGN);
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(page).toHaveURL(LOGIN_FOR_DESIGN);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await kept(page)).toMatchObject({ session: null, draft: { value: CODE } });
  await expect(question(page, 'Inicia sesión')).toBeVisible();
  await expect(field(page, 'Correo')).toHaveValue('ana@correo.com');
});

test('HU-CUE-004 · Sesión vencida al navegar', async ({ page }) => {
  await mockRenewalRejected(page);
  await storeSession(page, {}, -60);
  await page.goto('/profile');
  await expect(page).toHaveURL(`/login?returnTo=${encodeURIComponent('/profile')}`);
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  await mockSignedIn(page);
  await signIn(page);
  await expect(page).toHaveURL('/profile');
  await expect(question(page, 'Perfil')).toBeFocused();
});
