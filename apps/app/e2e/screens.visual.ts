import type { Page } from '@playwright/test';
import { loginButton, mockSignInError, openLogin, signIn } from './support/login.ts';
import {
  fillReset,
  mockConfirmError,
  openRecover,
  reachCode,
  saveButton,
} from './support/recover.ts';
import {
  acceptLegal,
  continueEmpty,
  expect,
  fillForm,
  openRegister,
  question,
  reachEmail,
  reachPassword,
  storeSession,
  submitButton,
  test,
} from './support/register.ts';
import { codeError, codeField, openDialog, openSignedIn } from './support/verify-email.ts';

const EMPLOYEE = { user_role: 'employee', aal: 'aal2' };
const ADMIN = { user_role: 'admin', aal: 'aal2' };

/** Toda la página, con las letras de la marca ya puestas. */
async function expectSameScreen(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
}

test('HU-CUE-003 · Captura: entrar', async ({ page }) => {
  await openLogin(page);
  await expectSameScreen(page, 'login');
});

test('HU-CUE-003 · Captura: entrar con errores', async ({ page }) => {
  await openLogin(page);
  await loginButton(page).click();
  await expect(page.locator('#password-error')).not.toBeEmpty();
  await expectSameScreen(page, 'login-vacio');
  await mockSignInError(page, 401, 'invalid_credentials');
  await signIn(page);
  await expect(page.getByRole('alert')).toBeVisible();
  await expectSameScreen(page, 'login-rechazado');
});

test('HU-CUE-001 · Captura: registro, nombre', async ({ page }) => {
  await openRegister(page);
  await expectSameScreen(page, 'registro-nombre');
  await continueEmpty(page, '#firstNames-error');
  await expectSameScreen(page, 'registro-nombre-vacio');
});

test('HU-CUE-001 · Captura: registro, correo', async ({ page }) => {
  await openRegister(page);
  await reachEmail(page);
  await expect(page.getByLabel('Correo', { exact: true })).toBeVisible();
  await expectSameScreen(page, 'registro-correo');
});

test('HU-CUE-001 · Captura: registro, contraseña', async ({ page }) => {
  await openRegister(page);
  await reachPassword(page);
  await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible();
  await expectSameScreen(page, 'registro-contrasena');
});

test('HU-CUE-001 · Captura: registro, último paso', async ({ page }) => {
  await openRegister(page);
  await fillForm(page);
  await expect(acceptLegal(page)).toBeChecked();
  await expectSameScreen(page, 'registro-final');
});

test('HU-CUE-002 · Captura: código después del registro', async ({ page }) => {
  await openRegister(page);
  await fillForm(page);
  // Reloj quieto: la espera para pedir otro código se queda en 60 s.
  await page.clock.setFixedTime(new Date());
  await submitButton(page).click();
  await expect(question(page, 'Verifica tu correo')).toBeVisible();
  await expectSameScreen(page, 'verificar-correo');
});

test('HU-CUE-002 · Captura: aviso y ventana del código', async ({ page }) => {
  await openSignedIn(page);
  await expect(page.getByRole('button', { name: 'Escribir el código' })).toBeVisible();
  await expectSameScreen(page, 'inicio-sin-verificar');
  await openDialog(page);
  await expect(codeField(page)).toBeVisible();
  await expectSameScreen(page, 'verificar-correo-ventana');
});

test('HU-CUE-006 · Captura: recuperar la contraseña', async ({ page }) => {
  await openRecover(page);
  await expectSameScreen(page, 'recuperar-paso-1');
  // Reloj quieto: la espera para pedir otro código se queda en 60 s.
  await page.clock.setFixedTime(new Date());
  await reachCode(page);
  await expect(codeField(page)).toBeFocused();
  await expectSameScreen(page, 'recuperar-paso-2');
  await mockConfirmError(page, 422, 'code_expired');
  await fillReset(page);
  await saveButton(page).click();
  await expect(codeError(page)).not.toBeEmpty();
  await expectSameScreen(page, 'recuperar-paso-2-error');
});

for (const [name, claims, path] of [
  ['empleada', EMPLOYEE, '/staff/today'],
  ['admin', ADMIN, '/admin/today'],
] as const) {
  test(`HU-GEN-002 · Captura: panel de la ${name}`, async ({ page }) => {
    await storeSession(page, claims);
    await page.goto(path);
    await expect(question(page, 'Hoy')).toBeVisible();
    await expectSameScreen(page, `panel-${name}`);
  });
}
