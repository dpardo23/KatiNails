import {
  expect,
  fillForm,
  openRegister,
  question,
  skipCode,
  storeSession,
  submitButton,
  test,
} from './support/register.ts';
import {
  CODE,
  codeField,
  mockVerified,
  notice,
  openDialog,
  openSignedIn,
  resendButton,
  success,
} from './support/verify-email.ts';

const CONTACTS = '**/rest/v1/profile_contacts*';
const DESIGN = '/?design=flores&step=5';

test.beforeEach(async ({ page }) => {
  await mockVerified(page);
});

test('HU-CUE-002 · El código después de crear la cuenta', async ({ page }) => {
  await page.goto('/privacy');
  await openRegister(page, `?returnTo=${encodeURIComponent(DESIGN)}`);
  await fillForm(page);
  await submitButton(page).click();
  await expect(question(page, 'Verifica tu correo')).toBeVisible();
  await expect(page).toHaveURL(/\/verify-email\?returnTo=/);
  await expect(page).toHaveTitle('Verifica tu correo en Katinails');
  await expect(page.getByText('ana@correo.com')).toBeVisible();
  await expect(codeField(page)).toBeFocused();
  await expect(notice(page)).toHaveCount(0);
  // El registro acaba de enviar el primer código.
  await expect(resendButton(page)).toHaveText(/en \d+ s$/);

  await skipCode(page);
  await expect(page).toHaveURL(DESIGN);
  await expect(notice(page)).toBeVisible();
  // La cuenta sigue en el diálogo.
  await openDialog(page);
  await expect(resendButton(page)).toHaveText(/en \d+ s$/);
  await page.keyboard.press('Escape');

  // Ni el registro ni el código quedan en el historial.
  await page.goBack();
  await expect(page).toHaveURL('/privacy');
});

test('HU-CUE-002 · Verificar después de crear la cuenta', async ({ page }) => {
  await openRegister(page, `?returnTo=${encodeURIComponent(DESIGN)}`);
  await fillForm(page);
  await submitButton(page).click();
  await codeField(page).pressSequentially(CODE);
  await expect(success(page)).toBeFocused();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(DESIGN);
  await expect(notice(page)).toHaveCount(0);
});

test('HU-CUE-002 · La pantalla del código sigue al recargar', async ({ page }) => {
  await openSignedIn(page, `/verify-email?returnTo=${encodeURIComponent(DESIGN)}`);
  // Safari anota un error si se recarga con la lectura de la cuenta a medias.
  await expect(page.getByText('ana@correo.com')).toBeVisible();
  await page.reload();
  await expect(page.getByText('ana@correo.com')).toBeVisible();
  await expect(resendButton(page)).toBeEnabled();
  await codeField(page).pressSequentially(CODE);
  await expect(success(page)).toBeVisible();
});

test('HU-CUE-002 · Si no se puede leer la cuenta, la pantalla del código sirve igual', async ({
  page,
}) => {
  await page.route(CONTACTS, (route) => route.abort());
  await openSignedIn(page, '/verify-email');
  await codeField(page).pressSequentially(CODE);
  await expect(success(page)).toBeVisible();
});

test('HU-CUE-002 · Sin sesión, la pantalla del código lleva a la página de origen', async ({
  page,
}) => {
  await page.goto(`/verify-email?returnTo=${encodeURIComponent(DESIGN)}`);
  await expect(page).toHaveURL(DESIGN);
});

test('HU-CUE-002 · Con el correo ya verificado, la pantalla del código sale sola', async ({
  page,
}) => {
  await page.route(CONTACTS, (route) =>
    route.fulfill({
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*, authorization, apikey',
      },
      json: [{ email: 'ana@correo.com', email_verified_at: '2026-12-24T12:00:00Z' }],
    }),
  );
  await openSignedIn(page, '/verify-email');
  await expect(page).toHaveURL('/');
});

test('HU-CUE-002 · Un regreso a otro sitio lleva al inicio', async ({ page }) => {
  await openSignedIn(page, `/verify-email?returnTo=${encodeURIComponent('//otro-sitio.com')}`);
  await skipCode(page);
  await expect(page).toHaveURL('/');
});

for (const role of ['employee', 'admin']) {
  test(`HU-CUE-002 · Al personal no se le pide verificar el correo: ${role}`, async ({ page }) => {
    await storeSession(page, { user_role: role });
    // La pantalla del código sale sola cuando ya se leyó la cuenta.
    await page.goto('/verify-email');
    await expect(page).toHaveURL('/');
    await expect(notice(page)).toHaveCount(0);
  });
}
