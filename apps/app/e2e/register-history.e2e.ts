import type { Page } from '@playwright/test';
import {
  API,
  expect,
  field,
  fillForm,
  fillPassword,
  hold,
  mockApiError,
  nextButton,
  openRegister,
  PASSWORD,
  PWNED,
  question,
  reachEmail,
  reachFinish,
  reachPassword,
  skipCode,
  submitButton,
  test,
} from './support/register.ts';

const backButton = (page: Page) => page.getByRole('button', { name: 'Atrás' });

/** Dos cuadros después, la pantalla ya muestra lo que hizo la última respuesta. */
const settle = (page: Page) =>
  page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );

test.beforeEach(async ({ page }) => {
  await page.goto('/privacy');
  await openRegister(page);
});

test('HU-CUE-001 · El "Atrás" de la pantalla y el del teléfono recorren el mismo camino', async ({
  page,
}) => {
  await reachPassword(page);
  await expect(question(page, 'Crea tu contraseña')).toBeVisible();
  await backButton(page).click();
  await expect(question(page, '¿Cuál es tu correo?')).toBeVisible();
  await page.goBack();
  await expect(question(page, '¿Cómo te llamas?')).toBeVisible();
  await expect(field(page, 'Nombres')).toHaveValue('Ana María');
  await page.goBack();
  await expect(page).toHaveURL('/privacy');
});

test('HU-CUE-001 · Con la cuenta creada, "atrás" no vuelve al formulario', async ({ page }) => {
  await fillForm(page);
  await submitButton(page).click();
  await skipCode(page);
  await expect(page).toHaveURL('/');
  await page.goBack();
  await expect(page).toHaveURL('/privacy');
});

test('HU-CUE-001 · Si la contraseña cambia mientras se revisa, no avanza', async ({ page }) => {
  const release = await hold(page, PWNED);
  await reachPassword(page);
  await fillPassword(page);
  await nextButton(page).click();
  await expect(nextButton(page)).toBeDisabled();
  await fillPassword(page, 'luna verde de ene');
  release();
  await expect(nextButton(page)).toBeEnabled();
  await settle(page);
  await expect(question(page, 'Crea tu contraseña')).toBeVisible();
});

test('HU-CUE-001 · Volver atrás mientras se revisa la contraseña se respeta', async ({ page }) => {
  const release = await hold(page, PWNED);
  await reachPassword(page);
  await fillPassword(page);
  await nextButton(page).click();
  await expect(nextButton(page)).toBeDisabled();
  await page.goBack();
  await expect(question(page, '¿Cuál es tu correo?')).toBeVisible();
  release();
  await expect(nextButton(page)).toBeEnabled();
  await settle(page);
  await expect(question(page, '¿Cuál es tu correo?')).toBeVisible();
});

test('HU-CUE-001 · Una respuesta tardía no trae de vuelta al registro', async ({ page }) => {
  await mockApiError(page, 500, 'internal_error');
  const release = await hold(page, API);
  await fillForm(page);
  await submitButton(page).click();
  await expect(page.getByRole('button', { name: 'Creando tu cuenta…' })).toBeVisible();
  await page.getByRole('banner').getByRole('link').first().click();
  await expect(page).toHaveURL('/');
  const answered = page.waitForResponse(API);
  release();
  await answered;
  await settle(page);
  await expect(page).toHaveURL('/');
});

test('HU-CUE-001 · Los toques cuentan apenas cambia la pregunta', async ({ page }) => {
  await reachEmail(page);
  await expect(question(page, '¿Cuál es tu correo?')).toBeVisible();
  // Toca el punto sin esperar a que termine la animación.
  const box = await backButton(page).boundingBox();
  if (!box) throw new Error('"Atrás" no se ve.');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(question(page, '¿Cómo te llamas?')).toBeVisible();
});

test('HU-CUE-001 · Un doble toque en "Continuar" no abre la pregunta con error', async ({
  page,
}) => {
  await field(page, 'Nombres').fill('Ana');
  await field(page, 'Apellidos').fill('Pérez');
  await nextButton(page).dblclick();
  await expect(question(page, '¿Cuál es tu correo?')).toBeVisible();
  await settle(page);
  await expect(page.locator('#email-error')).toBeEmpty();
  // Pasar por el campo sin escribir tampoco es un error.
  await field(page, 'Correo').blur();
  await settle(page);
  await expect(page.locator('#email-error')).toBeEmpty();
});

test('HU-CUE-001 · Al volver al último paso, el foco va a la edad elegida', async ({ page }) => {
  await reachFinish(page);
  const teen = page.getByRole('radio', { name: 'Tengo entre 14 y 18 años' });
  await teen.check();
  await backButton(page).click();
  await expect(question(page, 'Crea tu contraseña')).toBeVisible();
  await nextButton(page).click();
  await expect(teen).toBeFocused();
  await page.keyboard.press('Space');
  await expect(teen).toBeChecked();
});

test('HU-CUE-001 · El mensaje de un envío se ve solo en su pregunta', async ({ page }) => {
  await mockApiError(page, 429, 'rate_limited', { retryAfter: 120 });
  await fillForm(page);
  await submitButton(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await backButton(page).click();
  await expect(question(page, 'Crea tu contraseña')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('HU-CUE-001 · La API rechaza datos de dos preguntas', async ({ page }) => {
  await mockApiError(page, 400, 'validation_failed', { fields: ['lastNames', 'email'] });
  await fillForm(page);
  await submitButton(page).click();
  await expect(page.locator('#lastNames-error')).toHaveText('Revisa este dato');
  await field(page, 'Apellidos').fill('Pérez');
  await nextButton(page).click();
  await expect(page.locator('#email-error')).toHaveText('Revisa este dato');
  await expect(field(page, 'Correo')).toBeFocused();
  await field(page, 'Correo').fill('otra@correo.com');
  await nextButton(page).click();
  await expect(submitButton(page)).toBeEnabled();
});

test('HU-CUE-001 · Con el correo repetido se conserva la contraseña', async ({ page }) => {
  await mockApiError(page, 409, 'email_taken');
  await fillForm(page);
  await submitButton(page).click();
  await expect(question(page, '¿Cuál es tu correo?')).toBeVisible();
  await field(page, 'Correo').fill('otra@correo.com');
  await nextButton(page).click();
  await expect(question(page, 'Último paso')).toBeVisible();
  await backButton(page).click();
  await expect(field(page, 'Contraseña')).toHaveValue(PASSWORD);
});

test('HU-CUE-001 · El aviso del correo queda sobre la foto', async ({ page }) => {
  await fillForm(page);
  await submitButton(page).click();
  await skipCode(page);
  await expect(page).toHaveURL('/');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/register');
  const notice = page.getByRole('complementary', { name: 'Verificación del correo' });
  await expect(notice).toBeVisible();
  const isOnTop = await notice.evaluate((aside) => {
    const { left, top, width, height } = aside.getBoundingClientRect();
    return [0.1, 0.5, 0.9].every((part) =>
      aside.contains(document.elementFromPoint(left + width * part, top + height / 2)),
    );
  });
  expect(isOnTop).toBe(true);
});
