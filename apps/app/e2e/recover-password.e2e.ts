import { expect, field, PWNED, test } from './support/register.ts';
import {
  fillReset,
  mockChanged,
  mockConfirmError,
  NEW_PASSWORD,
  newPassword,
  openRecover,
  passwordError,
  reachCode,
  repeated,
  saveButton,
  sendButton,
} from './support/recover.ts';
import { CODE, codeField, watch } from './support/verify-email.ts';

// Cumple las reglas, y las pruebas simulan que se filtró. Es el resto de su huella SHA-1.
const BREACHED = 'Luna2026!';
const BREACHED_SUFFIX = 'B2FDCA55007F549A7C324D8C5425E1F4143';

test.beforeEach(async ({ page }) => {
  await openRecover(page);
});

test('HU-CUE-006 · Ayudas de la contraseña nueva', async ({ page }) => {
  await reachCode(page);
  const status = page.locator('#password-status');
  const lit = page.getByTestId('password-bar').locator('[data-lit=true]');
  await newPassword(page).fill('luna');
  await expect(lit).toHaveCount(1);
  await expect(status).toHaveText('Falta: 8 caracteres, una mayúscula, un número y un símbolo');
  await newPassword(page).fill(NEW_PASSWORD);
  await expect(lit).toHaveCount(5);
  await expect(status).toHaveText('Contraseña lista');

  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await expect(newPassword(page)).toHaveAttribute('type', 'text');
  await expect(repeated(page)).toHaveAttribute('type', 'text');

  await repeated(page).fill('sol de mayo');
  await repeated(page).blur();
  await expect(page.locator('#confirmPassword-error')).toHaveText('Las contraseñas no coinciden');
  await repeated(page).fill(NEW_PASSWORD);
  await expect(page.locator('#confirmPassword-error')).toBeEmpty();
});

test('HU-CUE-006 · Contraseña filtrada', async ({ page }) => {
  const sent = watch(page, '/password-resets/confirm');
  await page.route(PWNED, (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: `${BREACHED_SUFFIX}:42`,
    }),
  );
  await reachCode(page);
  await fillReset(page, BREACHED);
  await expect(passwordError(page)).toHaveText(
    'Esta contraseña apareció en una filtración. Elige otra',
  );
  await saveButton(page).click();
  await expect(newPassword(page)).toBeFocused();
  expect(sent).toHaveLength(0);

  // Está filtrada para cualquier cuenta: cambiar el correo no la acepta.
  await page.getByRole('button', { name: 'Cambiar correo' }).click();
  await field(page, 'Correo').fill('lia@correo.com');
  await sendButton(page).click();
  await expect(passwordError(page)).toHaveText(/filtración/);
});

test('HU-CUE-006 · Contraseña filtrada que se descubre al guardar', async ({ page }) => {
  const sent = watch(page, '/password-resets/confirm');
  await reachCode(page);
  // Al salir del campo no hay respuesta; al guardar, sí.
  await page.route(PWNED, (route) => route.abort());
  await fillReset(page, BREACHED);
  await page.route(PWNED, (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: `${BREACHED_SUFFIX}:42`,
    }),
  );
  await saveButton(page).click();
  await expect(passwordError(page)).toHaveText(/filtración/);
  await expect(newPassword(page)).toBeFocused();
  await expect(codeField(page)).toHaveValue(CODE);
  expect(sent).toHaveLength(0);
});

test('HU-CUE-006 · Have I Been Pwned no responde', async ({ page }) => {
  // Nunca contesta: la app deja de esperar a los 3 s.
  await page.route(PWNED, () => undefined);
  await reachCode(page);
  await fillReset(page);
  await saveButton(page).click();
  await expect(page).toHaveURL('/login', { timeout: 10_000 });
});

test('HU-CUE-006 · La contraseña lleva el nombre o el celular', async ({ page }) => {
  await mockConfirmError(page, 'validation_failed', { fields: ['password'] });
  await reachCode(page);
  await fillReset(page);
  await saveButton(page).click();
  await expect(passwordError(page)).toHaveText(/^No uses tu nombre, correo, celular/);
  await expect(newPassword(page)).toBeFocused();
  // El código sigue sirviendo.
  await expect(codeField(page)).toHaveValue(CODE);
  await newPassword(page).fill('luna verde de enero');
  await expect(passwordError(page)).toBeEmpty();
});

test('HU-CUE-006 · La contraseña rechazada en una cuenta sirve para otra', async ({ page }) => {
  await mockConfirmError(page, 'validation_failed', { fields: ['password'] });
  await reachCode(page);
  await fillReset(page);
  await saveButton(page).click();
  await expect(passwordError(page)).toHaveText(/^No uses tu nombre, correo, celular/);

  await page.getByRole('button', { name: 'Cambiar correo' }).click();
  await field(page, 'Correo').fill('lia@correo.com');
  await sendButton(page).click();
  await expect(newPassword(page)).toHaveValue(NEW_PASSWORD);
  await expect(passwordError(page)).toBeEmpty();
  await mockChanged(page);
  await codeField(page).fill(CODE);
  await saveButton(page).click();
  await expect(page).toHaveURL('/login');
});
