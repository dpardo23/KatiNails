import {
  adult,
  alertOf,
  completeStep,
  country,
  mockOnboardingError,
  mockProfileCreated,
  mockProfileExists,
  ONBOARDING_PATH,
  ONBOARDINGS,
  openOnboarding,
  startButton,
  welcome,
} from './support/google-onboarding.ts';
import { boxOf } from './support/layout.ts';
import { selector } from './support/locale.ts';
import {
  accept,
  acceptLegal,
  expect,
  field,
  hold,
  mockApi,
  REQUEST_ID,
  test,
} from './support/register.ts';
import {
  DESIGN,
  expiredDialog,
  LOGIN_FOR_DESIGN,
  loggedOut,
  mockLogout,
  mockRenewalRejected,
} from './support/session.ts';
import { watch } from './support/verify-email.ts';

const phoneError = '#phoneNumber-error';
const keysOf = (sent: ReturnType<typeof watch>) =>
  sent.map(({ headers }) => headers['idempotency-key']);

test.beforeEach(async ({ page }) => {
  await openOnboarding(page);
});

test('HU-CUE-020 · Celular ya registrado', async ({ page }) => {
  await mockOnboardingError(page, 409, 'phone_taken');
  const sent = watch(page, ONBOARDING_PATH);
  await field(page, 'Celular').fill('71234567');
  await completeStep(page);
  await startButton(page).click();
  const error = page.locator(phoneError);
  await expect(error).toContainText('Este celular ya tiene una cuenta. ¿Quieres iniciar sesión?');
  const salon = error.getByText(
    'Si te registraron en el salón, pide tu enlace de activación por WhatsApp',
    { exact: true },
  );
  await expect(salon).toBeVisible();
  await expect(field(page, 'Celular')).toBeFocused();
  await expect(field(page, 'Celular')).toHaveAttribute('aria-invalid', 'true');

  // El mismo número, escrito de otra forma, no se envía de nuevo.
  await field(page, 'Celular').fill('7123-4567');
  await startButton(page).click();
  await expect(error).toContainText('Este celular ya tiene una cuenta');
  expect(sent).toHaveLength(1);
  await mockProfileCreated(page);
  await field(page, 'Celular').fill('71234568');
  await expect(error).toBeEmpty();
  await startButton(page).click();
  await expect(page).toHaveURL(DESIGN);
  expect(new Set(keysOf(sent)).size).toBe(2);
});

test('HU-CUE-020 · Celular ya registrado: "iniciar sesión" lleva a entrar con la otra cuenta', async ({
  page,
}) => {
  await mockLogout(page);
  await mockOnboardingError(page, 409, 'phone_taken');
  await field(page, 'Celular').fill('71234567');
  await completeStep(page);
  await startButton(page).click();
  await page.getByRole('button', { name: 'iniciar sesión' }).click();
  await expect(page).toHaveURL(LOGIN_FOR_DESIGN);
  await expect(loggedOut(page)).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(LOGIN_FOR_DESIGN);
});

test('HU-CUE-020 · Correo ya registrado', async ({ page }) => {
  await mockLogout(page);
  await mockOnboardingError(page, 409, 'email_taken');
  await completeStep(page);
  await startButton(page).click();
  await expect(alertOf(page)).toHaveText(
    'Este correo ya tiene una cuenta. ¿Quieres iniciar sesión?',
  );
  await expect(alertOf(page)).toBeFocused();
  await alertOf(page).getByRole('button', { name: 'iniciar sesión' }).click();
  await expect(page).toHaveURL(LOGIN_FOR_DESIGN);
});

test('HU-CUE-020 · Celular con formato inválido, y al cambiar el país', async ({ page }) => {
  const sent = watch(page, ONBOARDING_PATH);
  await field(page, 'Celular').fill('912 345 678');
  await field(page, 'Nombres').focus();
  await expect(page.locator(phoneError)).toHaveText(
    'Revisa el número: debe tener el formato de tu país',
  );
  await completeStep(page);
  await startButton(page).click();
  await expect(field(page, 'Celular')).toBeFocused();
  expect(sent).toEqual([]);

  await country(page).selectOption('PE');
  await expect(page.locator(phoneError)).toBeEmpty();
  await expect(page.getByText('+51', { exact: true })).toBeVisible();
  await mockProfileCreated(page);
  await startButton(page).click();
  await expect(page).toHaveURL(DESIGN);
  expect(sent[0]?.body).toMatchObject({ phone: '+51912345678' });
});

test('HU-CUE-020 · Pega el celular con su prefijo', async ({ page }) => {
  const sent = watch(page, ONBOARDING_PATH);
  await mockProfileCreated(page);
  await field(page, 'Celular').focus();
  await page.keyboard.insertText('+591 71234567');
  await completeStep(page);
  await expect(page.locator(phoneError)).toBeEmpty();
  await startButton(page).click();
  await expect(page).toHaveURL(DESIGN);
  expect(sent[0]?.body).toMatchObject({ phone: '+59171234567' });
});

for (const [name, target] of [
  ['la aceptación', acceptLegal],
  ['la edad', adult],
] as const) {
  test(`HU-CUE-020 · El error que aparece al salir del celular no se lleva el toque en ${name}`, async ({
    page,
  }) => {
    await field(page, 'Celular').fill('7123');
    const { x, y } = await boxOf(target(page));
    await page.mouse.move(x + 5, y + 5);
    await page.mouse.down();
    // Lo que tarda en abrirse un error.
    await page.waitForTimeout(400);
    await page.mouse.up();
    await expect(target(page)).toBeChecked();
    await expect(page.locator(phoneError)).not.toBeEmpty();
  });
}

test('HU-CUE-020 · Sin celular, el campo no viaja', async ({ page }) => {
  await mockProfileCreated(page, false);
  const sent = watch(page, ONBOARDING_PATH);
  await completeStep(page);
  await startButton(page).click();
  await expect(page).toHaveURL(DESIGN);
  expect(sent[0]?.body).not.toHaveProperty('phone');
});

test('HU-CUE-020 · La API rechaza un campo', async ({ page }) => {
  await mockOnboardingError(page, 400, 'validation_failed', { fields: ['phone', 'lastNames'] });
  await field(page, 'Celular').fill('71234567');
  await completeStep(page);
  await startButton(page).click();
  await expect(page.locator('#lastNames-error')).toHaveText('Revisa este dato');
  await expect(page.locator(phoneError)).toHaveText('Revisa este dato');
  await expect(field(page, 'Apellidos')).toBeFocused();
  await expect(alertOf(page)).toContainText(REQUEST_ID);
  await field(page, 'Apellidos').fill('Rojas');
  await field(page, 'Celular').fill('71234568');
  await mockProfileCreated(page);
  await startButton(page).click();
  await expect(page).toHaveURL(DESIGN);
});

test('HU-CUE-020 · La API rechaza la edad: se puede elegir la misma', async ({ page }) => {
  await mockOnboardingError(page, 400, 'validation_failed', { fields: ['ageDeclaration'] });
  await completeStep(page);
  await startButton(page).click();
  await expect(page.getByText('Revisa este dato')).toBeVisible();
  await expect(adult(page)).toBeFocused();
  await mockProfileCreated(page);
  await startButton(page).click();
  await expect(page).toHaveURL(DESIGN);
});

test('HU-CUE-020 · Sin conexión y error', async ({ page, context }) => {
  await field(page, 'Celular').fill('71234567');
  await completeStep(page);
  await context.setOffline(true);
  await expect(page.getByText('Sin conexión', { exact: true })).toBeInViewport();
  await expect(startButton(page)).toBeDisabled();
  // Con Enter tampoco se envía.
  await field(page, 'Celular').press('Enter');
  await expect(alertOf(page)).toHaveCount(0);
  await context.setOffline(false);
  await expect(startButton(page)).toBeEnabled();
  await expect(field(page, 'Celular')).toHaveValue('71234567');
  await expect(adult(page)).toBeChecked();

  await mockOnboardingError(page, 500, 'internal_error');
  await startButton(page).click();
  await expect(alertOf(page)).toHaveText(
    `No pudimos guardar tus datos. Intenta de nuevo. Código: ${REQUEST_ID}`,
  );
  await expect(alertOf(page)).toBeFocused();
  await expect(field(page, 'Apellidos')).toHaveValue('Pérez');
  await expect(field(page, 'Celular')).toHaveValue('71234567');
});

test('HU-CUE-020 · Un reintento después de un corte repite la llave y el cuerpo', async ({
  page,
}) => {
  // Cabe entera: al cambiar de idioma se acorta, y si se desplazara el toque caería fuera del botón.
  await page.setViewportSize({ width: 375, height: 1000 });
  const sent = watch(page, ONBOARDING_PATH);
  await page.route(ONBOARDINGS, (route) =>
    route.request().method() === 'POST' ? route.abort('connectionreset') : route.fallback(),
  );
  await completeStep(page);
  await startButton(page).click();
  await expect(alertOf(page)).toContainText('No pudimos conectarnos');
  await mockApi(page, 502, '<h1>Bad gateway</h1>', ONBOARDINGS);
  await startButton(page).click();
  await expect(alertOf(page)).toHaveText('No pudimos guardar tus datos. Intenta de nuevo.');
  // Cambiar el idioma no es cambiar los datos.
  await selector(page).selectOption('en');
  await mockProfileCreated(page);
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(page).toHaveURL(DESIGN);
  expect(sent).toHaveLength(3);
  expect(new Set(keysOf(sent)).size).toBe(1);
  expect(sent[2]?.body).toEqual(sent[0]?.body);
});

test('HU-CUE-020 · Un doble toque es un solo envío', async ({ page }) => {
  await mockProfileCreated(page);
  const release = await hold(page, ONBOARDINGS);
  const sent = watch(page, ONBOARDING_PATH);
  await completeStep(page);
  await startButton(page).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(startButton(page)).toBeDisabled();
  await expect(page.locator('[inert] #firstNames')).toHaveCount(1);
  release();
  await expect(page).toHaveURL(DESIGN);
  expect(sent).toHaveLength(1);
});

test('HU-CUE-020 · El perfil ya estaba creado: sigue a donde iba', async ({ page }) => {
  await mockOnboardingError(page, 409, 'profile_already_exists');
  await mockProfileExists(page);
  await completeStep(page);
  await startButton(page).click();
  await expect(page).toHaveURL(DESIGN);
  await expect(alertOf(page)).toHaveCount(0);
});

test('HU-CUE-020 · Muchos intentos', async ({ page }) => {
  await mockOnboardingError(page, 429, 'rate_limited', { retryAfter: 40 });
  await completeStep(page);
  await startButton(page).click();
  await expect(alertOf(page)).toContainText('Intenta de nuevo en 1 min');
  await expect(field(page, 'Nombres')).toHaveValue('Ana');
});

test('HU-CUE-020 · La sesión venció: entra de nuevo con Google', async ({ page }) => {
  await mockRenewalRejected(page);
  await mockOnboardingError(page, 401, 'session_expired');
  await accept(page);
  await adult(page).check();
  await startButton(page).click();
  await expect(page).toHaveURL(LOGIN_FOR_DESIGN);
  await expect(page.getByText('Tu sesión venció', { exact: true })).toBeVisible();
  // El diálogo pide una contraseña, y esta cuenta no tiene.
  await expect(expiredDialog(page)).toHaveCount(0);
});

test('HU-CUE-020 · Una respuesta que llega después de salir no la trae de vuelta', async ({
  page,
}) => {
  await mockLogout(page);
  await mockProfileCreated(page);
  const release = await hold(page, ONBOARDINGS);
  await completeStep(page);
  const asked = page.waitForRequest(ONBOARDINGS);
  await startButton(page).click();
  await asked;
  await page.getByRole('button', { name: 'Usar otra cuenta' }).click();
  await expect(page).toHaveURL('/login');
  release();
  await page.waitForTimeout(300);
  await expect(page).toHaveURL('/login');
  await expect(welcome(page)).toHaveCount(0);
});
