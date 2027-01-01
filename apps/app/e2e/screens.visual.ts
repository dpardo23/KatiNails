import type { Page } from '@playwright/test';
import { completeStep, openOnboarding } from './support/google-onboarding.ts';
import { openLegalUpdate, PRIVACY, TERMS } from './support/legal-update.ts';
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
import {
  expiredDialog,
  loggedOut,
  logoutButton,
  mockLogout,
  mockRenewalRejected,
} from './support/session.ts';
import {
  CODE,
  codeError,
  codeField,
  mockVerifyError,
  notice,
  openDialog,
  openSignedIn,
} from './support/verify-email.ts';

const EMPLOYEE = { user_role: 'employee', aal: 'aal2' };
const ADMIN = { user_role: 'admin', aal: 'aal2' };

/** Toda la página, con las letras de la marca y el botón de Google ya puestos. */
async function expectSameScreen(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.google-cover')).toHaveCount(0);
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

test('HU-CUE-004 · Captura: perfil y salida', async ({ page }) => {
  await mockLogout(page);
  await openSignedIn(page, '/profile');
  await expect(notice(page)).toBeVisible();
  await expectSameScreen(page, 'perfil');
  await logoutButton(page).click();
  await expect(loggedOut(page)).toBeVisible();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  await expectSameScreen(page, 'login-salida');
});

test('HU-CUE-004 · Captura: entrar después de que venció', async ({ page }) => {
  await mockRenewalRejected(page);
  await storeSession(page, {}, -60);
  await page.goto('/profile');
  await expect(page.getByText('Tu sesión venció', { exact: true })).toBeVisible();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  await expectSameScreen(page, 'login-vencida');
});

test('HU-CUE-004 · Captura: sesión vencida', async ({ page }) => {
  await mockRenewalRejected(page);
  await mockVerifyError(page, 401, 'session_expired');
  await openSignedIn(page);
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(expiredDialog(page).getByText('Comprobación de seguridad lista')).toBeVisible();
  await expectSameScreen(page, 'entrar-de-nuevo');
});

test('HU-CUE-006 · Captura: recuperar la contraseña', async ({ page }) => {
  await openRecover(page);
  await expectSameScreen(page, 'recuperar-paso-1');
  // Reloj quieto: la espera para pedir otro código se queda en 60 s.
  await page.clock.setFixedTime(new Date());
  await reachCode(page);
  await expect(codeField(page)).toBeFocused();
  await expectSameScreen(page, 'recuperar-paso-2');
  await mockConfirmError(page, 'code_expired');
  await fillReset(page);
  await saveButton(page).click();
  await expect(codeError(page)).not.toBeEmpty();
  await expectSameScreen(page, 'recuperar-paso-2-error');
});

test('HU-CUE-008 · Captura: versión nueva de los documentos', async ({ page }) => {
  await openLegalUpdate(page);
  await expectSameScreen(page, 'documentos-nuevos-uno');
  // Entera a la vista: el botón fijo queda en su lugar, al final.
  await page.setViewportSize({ width: 375, height: 1100 });
  await openLegalUpdate(page, [TERMS, PRIVACY]);
  await expectSameScreen(page, 'documentos-nuevos-dos');
});

test('HU-CUE-020 · Captura: primera vez con Google', async ({ page }) => {
  await openOnboarding(page);
  await completeStep(page);
  await expectSameScreen(page, 'primera-vez-google');
});

test('HU-CUE-020 · Captura: primera vez con Google, con la cuenta reiniciada', async ({ page }) => {
  await openOnboarding(page, { isRestarted: true });
  await completeStep(page);
  await expectSameScreen(page, 'primera-vez-google-aviso');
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
