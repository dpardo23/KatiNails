import type { Page } from '@playwright/test';
import { loginButton, mockSignedIn, openLogin, SESSIONS, signIn } from './support/login.ts';
import {
  expect,
  field,
  hold,
  mockApiError,
  nextButton,
  openRegister,
  PASSWORD,
  question,
  reachEmail,
  reachFinish,
  REQUEST_ID,
  submitButton,
  test,
} from './support/register.ts';
import { notice as verifyNotice, openDialog, resendButton } from './support/verify-email.ts';

const alert = (page: Page) => page.getByRole('alert');

const CLIENT = { user_role: 'client', aal: 'aal1' };
const EMPLOYEE = { user_role: 'employee', aal: 'aal2' };
const ADMIN = { user_role: 'admin', aal: 'aal2' };

test.beforeEach(async ({ page }) => {
  await openLogin(page);
});

test.describe('HU-CUE-003 · Correo que llega del registro', () => {
  test('HU-CUE-003 · desde la primera pregunta, una sola vez', async ({ page }) => {
    await openRegister(page);
    await reachEmail(page);
    await field(page, 'Correo').fill('ana@correo.com');
    await page.getByRole('button', { name: 'Atrás' }).click();
    await page.getByRole('link', { name: 'Inicia sesión' }).click();
    await expect(page).toHaveURL('/login');
    await expect(field(page, 'Correo')).toHaveValue('ana@correo.com');
    // Ya se usó: al volver a entrar no está.
    await page.getByRole('link', { name: 'Katinails, ir al inicio' }).click();
    await expect(page).toHaveURL('/');
    // La dirección cambia antes que la pantalla.
    await expect(question(page, 'Katinails')).toBeVisible();
    await page.goBack();
    await expect(field(page, 'Correo')).toHaveValue('');
  });

  test('HU-CUE-003 · en otra pestaña, esta queda como estaba', async ({ page, context }) => {
    // Lo simulado vale solo para esta página: la otra pestaña no sale a la red.
    await context.route(
      (url) => url.origin !== new URL(page.url()).origin,
      (route) => route.abort(),
    );
    await openRegister(page);
    await reachEmail(page);
    await field(page, 'Correo').fill('ana@correo.com');
    await page.getByRole('button', { name: 'Atrás' }).click();
    const opened = context.waitForEvent('page');
    await page.getByRole('link', { name: 'Inicia sesión' }).click({ modifiers: ['ControlOrMeta'] });
    const other = await opened;
    await expect(other).toHaveURL('/login');
    await other.close();
    await expect(page).toHaveURL('/register');
    await expect(field(page, 'Nombres')).toHaveValue('Ana María');
  });

  test('HU-CUE-003 · desde el error de un correo que ya tiene cuenta', async ({ page }) => {
    await openRegister(page, `?returnTo=${encodeURIComponent('/?design=flores')}`);
    await mockApiError(page, 409, 'email_taken');
    await reachFinish(page);
    await page.getByRole('radio', { name: 'Soy mayor de 18 años' }).check();
    await page.getByRole('checkbox', { name: /Acepto los/ }).check();
    await submitButton(page).click();
    await expect(nextButton(page)).toBeVisible();
    await page.locator('#email-error').getByRole('link', { name: 'iniciar sesión' }).click();
    await expect(field(page, 'Correo')).toHaveValue('ana@correo.com');
    await field(page, 'Contraseña').fill(PASSWORD);
    await loginButton(page).click();
    await expect(page).toHaveURL('/?design=flores');
  });
});

for (const [name, claims, origin, destination] of [
  ['clienta sin página de origen', CLIENT, undefined, '/'],
  ['clienta con página de origen', CLIENT, '/?design=flores&step=5', '/?design=flores&step=5'],
  ['clienta con otro sitio como origen', CLIENT, 'https://otro-sitio.com', '/'],
  ['clienta con otro sitio sin protocolo', CLIENT, '//otro-sitio.com', '/'],
  ['clienta con el panel de otra', CLIENT, '/admin/today', '/'],
  ['empleada', EMPLOYEE, undefined, '/staff/today'],
  ['empleada con página de origen', EMPLOYEE, '/?design=flores', '/staff/today'],
  ['admin', ADMIN, undefined, '/admin/today'],
  ['admin con página de origen', ADMIN, '/staff/today', '/admin/today'],
  ['empleada sin segundo factor', { ...EMPLOYEE, aal: 'aal1' }, '/staff/today', '/'],
  ['admin sin segundo factor', { ...ADMIN, aal: 'aal1' }, undefined, '/'],
] as const) {
  test(`HU-CUE-003 · Destino al entrar: ${name}`, async ({ page }) => {
    await page.goto('/privacy');
    await openLogin(page, origin ? `?returnTo=${encodeURIComponent(origin)}` : '');
    await mockSignedIn(page, claims);
    await signIn(page);
    await expect(page).toHaveURL(destination);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(verifyNotice(page)).toBeVisible({ visible: claims.user_role === 'client' });
    // El formulario no queda en el historial.
    await page.goBack();
    await expect(page).toHaveURL('/privacy');
  });
}

test('HU-CUE-003 · Con el correo sin verificar, el aviso sale sin recargar y sin espera', async ({
  page,
}) => {
  await signIn(page);
  await expect(page).toHaveURL('/');
  await openDialog(page);
  // Al entrar no se envía ningún código: ya se puede pedir uno.
  await expect(resendButton(page)).toBeEnabled();
});

test('HU-CUE-003 · Con el correo verificado no hay aviso', async ({ page }) => {
  await mockSignedIn(page, CLIENT, { emailVerified: true });
  await signIn(page);
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(verifyNotice(page)).toHaveCount(0);
});

test('HU-CUE-003 · Una cuenta sin rol va al inicio con su aviso y sin sesión', async ({ page }) => {
  await page.route('**/auth/v1/logout*', (route) => route.abort());
  await mockSignedIn(page, { user_role: undefined });
  await signIn(page);
  await expect(page).toHaveURL('/');
  await expect(alert(page)).toContainText(`No pudimos abrir tu cuenta`);
  await expect(alert(page)).toContainText(REQUEST_ID);
  expect(await page.evaluate(() => sessionStorage.getItem('katinails.session'))).toBeNull();
});

test('HU-CUE-003 · Con una barra al final de la dirección también entra', async ({ page }) => {
  await page.goto('/login/');
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  await signIn(page);
  await expect(page).toHaveURL('/');
});

test('HU-CUE-003 · Quien se va mientras espera, se queda donde fue', async ({ page }) => {
  const release = await hold(page, SESSIONS);
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Entrando…' })).toBeVisible();
  await page.getByRole('link', { name: 'Crea una' }).click();
  await expect(question(page, '¿Cómo te llamas?')).toBeVisible();
  release();
  await expect(verifyNotice(page)).toBeVisible();
  await expect(page).toHaveURL('/register');
});

test('HU-CUE-003 · Al entrar bien, el botón no vuelve mientras se baja la pantalla siguiente', async ({
  page,
}) => {
  const release = await hold(page, '**/assets/staff.today-*.js');
  await mockSignedIn(page, EMPLOYEE);
  const asked = page.waitForRequest('**/assets/staff.today-*.js');
  await signIn(page);
  await asked;
  await page.waitForTimeout(300);
  await expect(page.getByRole('button', { name: 'Entrando…' })).toBeDisabled();
  release();
  await expect(page).toHaveURL('/staff/today');
  await expect(question(page, 'Hoy')).toBeFocused();
});
