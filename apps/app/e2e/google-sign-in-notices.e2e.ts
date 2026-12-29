import type { Page } from '@playwright/test';
import { chooseAccount, googleSlot, mockGoogleError } from './support/google.ts';
import { loginButton, mockSignInError, openLogin, signIn } from './support/login.ts';
import {
  expect,
  field,
  fillForm,
  mockApiError,
  nextButton,
  openRegister,
  REQUEST_ID,
  submitButton,
  test,
} from './support/register.ts';

const FAILED = `No pudimos iniciar tu sesión con Google. Intenta de nuevo. Código: ${REQUEST_ID}`;

const alert = (page: Page) => page.getByRole('alert');

test('HU-CUE-005 · una espera sigue aunque se envíe por el otro lado', async ({ page }) => {
  const countdown = alert(page).filter({ hasText: 'Intenta de nuevo en' });
  const failed = alert(page).filter({ hasText: FAILED });
  await mockGoogleError(page, 500, 'internal_error');
  await openLogin(page);
  await mockSignInError(page, 429, 'rate_limited', { retryAfter: 60 });
  await signIn(page);
  await expect(countdown).toBeVisible();
  await chooseAccount(page);
  await expect(failed).toBeVisible();
  await expect(countdown).toBeVisible();
  await expect(loginButton(page)).toBeDisabled();

  await mockGoogleError(page, 429, 'rate_limited', { retryAfter: 60 });
  await openLogin(page);
  await chooseAccount(page);
  await expect(countdown).toBeVisible();
  await mockSignInError(page, 401, 'invalid_credentials');
  await signIn(page);
  await expect(alert(page).filter({ hasText: 'Correo o contraseña incorrectos' })).toBeVisible();
  await expect(countdown).toBeVisible();
  await expect(googleSlot(page)).toHaveAttribute('inert');
});

test('HU-CUE-005 · en el registro, la espera de Google sigue al volver', async ({ page }) => {
  await mockGoogleError(page, 429, 'rate_limited', { retryAfter: 60 });
  await openRegister(page);
  await chooseAccount(page);
  await expect(alert(page)).toContainText('Intenta de nuevo en');
  await field(page, 'Nombres').fill('Ana');
  await field(page, 'Apellidos').fill('Pérez');
  await nextButton(page).click();
  await expect(googleSlot(page)).toHaveCount(0);
  await page.goBack();
  await expect(alert(page)).toContainText('Intenta de nuevo en');
  await expect(googleSlot(page)).toHaveAttribute('inert');
});

test('HU-CUE-005 · en el registro, el aviso de Google reemplaza al del envío', async ({ page }) => {
  await mockApiError(page, 400, 'validation_failed', { fields: ['firstNames'] });
  await mockGoogleError(page, 500, 'internal_error');
  await openRegister(page);
  await fillForm(page);
  await submitButton(page).click();
  await expect(googleSlot(page)).toBeVisible();
  await expect(alert(page).filter({ hasText: REQUEST_ID })).toBeVisible();
  await chooseAccount(page);
  await expect(alert(page).filter({ hasText: FAILED })).toBeVisible();
  await expect(alert(page).filter({ hasText: REQUEST_ID })).toHaveCount(1);
});
