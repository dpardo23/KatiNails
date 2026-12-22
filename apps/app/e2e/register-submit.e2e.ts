import {
  accept,
  API,
  expect,
  field,
  fillForm,
  fillPassword,
  mockApi,
  mockApiError,
  mockCreated,
  PASSWORD,
  REQUEST_ID,
  submitButton,
  test,
  TURNSTILE,
  watchRegistrations,
} from './support/register.ts';

test.beforeEach(async ({ page }) => {
  await page.goto('/register');
  // La app ya arrancó: otra navegación de la prueba no se cruza con la suya.
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
});

test('HU-CUE-001 · Sin página de origen', async ({ page }) => {
  const sent = watchRegistrations(page);
  await fillForm(page);
  await submitButton(page).click();
  await expect(page).toHaveURL('/');
  const notice = page.getByRole('complementary', { name: 'Verificación del correo' });
  await expect(notice).toContainText('Verifica tu correo');
  await expect(notice).toContainText('ana@correo.com');
  // Sigue al recargar: sale de la cuenta, no del registro que acaba de hacer.
  await page.reload();
  await expect(notice).toBeVisible();

  expect(sent).toHaveLength(1);
  expect(sent[0]?.region).toBe('sa-east-1');
  expect(sent[0]?.key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-/);
  expect(sent[0]?.body).toEqual({
    firstNames: 'Ana María',
    paternalLastName: 'Pérez',
    maternalLastName: '',
    phone: '+59171234567',
    email: 'ana@correo.com',
    password: PASSWORD,
    ageDeclaration: 'adult',
    acceptLegal: true,
    consents: { photos: false, promotions: false, health: false },
    keepSession: false,
    locale: 'es',
    turnstileToken: 'ficha-1',
  });
});

test('HU-CUE-001 · Regreso a la página de origen con su búsqueda', async ({ page }) => {
  // La reserva aún no existe: el mecanismo se prueba con el inicio.
  await page.goto(`/register?returnTo=${encodeURIComponent('/?design=flores&step=5')}`);
  await fillForm(page);
  await submitButton(page).click();
  await expect(page).toHaveURL('/?design=flores&step=5');
});

for (const origin of ['//otro-sitio.com', 'https://otro-sitio.com', '/\\otro-sitio.com']) {
  test(`HU-CUE-001 · Un regreso a otro sitio lleva al inicio: ${origin}`, async ({ page }) => {
    await page.goto(`/register?returnTo=${encodeURIComponent(origin)}`);
    await fillForm(page);
    await submitButton(page).click();
    await expect(page).toHaveURL('/');
  });
}

test('HU-CUE-001 · Correo ya registrado', async ({ page }) => {
  await mockApiError(page, 409, 'email_taken');
  await fillForm(page);
  await submitButton(page).click();
  const error = page.locator('#email-error');
  await expect(error).toHaveText('Este correo ya tiene una cuenta. ¿Quieres iniciar sesión?');
  await expect(page.getByRole('region', { name: 'Revisa estos datos' })).toBeFocused();
  await expect(field(page, 'Contraseña')).toHaveValue(PASSWORD);

  await error.getByRole('link', { name: 'iniciar sesión' }).click();
  await expect(page).toHaveURL('/login');
  // El correo pasa por memoria: el historial se guarda en disco.
  const state = await page.evaluate(() => JSON.stringify(history.state ?? null));
  expect(state).not.toContain('ana@correo.com');
});

test('HU-CUE-001 · Celular ya registrado', async ({ page }) => {
  await mockApiError(page, 409, 'phone_taken');
  await fillForm(page);
  await submitButton(page).click();
  const lines = page.locator('#phoneNumber-error p');
  await expect(lines).toHaveText([
    'Este celular ya tiene una cuenta. ¿Quieres iniciar sesión?',
    'Si te registraron en el salón, pide tu enlace de activación por WhatsApp',
  ]);
  await field(page, 'Celular').fill('76543210');
  await expect(lines).toHaveCount(0);
});

test('HU-CUE-001 · Doble toque', async ({ page }) => {
  const sent = watchRegistrations(page);
  let release: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => (release = resolve));
  await page.route(API, async (route) => {
    await wait;
    await route.fallback();
  });
  await fillForm(page);
  // Los dos toques llegan antes de que la pantalla se vuelva a dibujar.
  await submitButton(page).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  const sending = page.getByRole('button', { name: 'Creando tu cuenta…' });
  await expect(sending).toBeDisabled();
  await expect.poll(() => sent.length).toBe(1);
  release();
  await expect(page).toHaveURL('/');
  expect(sent).toHaveLength(1);
});

test('HU-CUE-001 · Sin conexión', async ({ page, context }) => {
  await fillForm(page);
  await context.setOffline(true);
  await expect(page.getByText('Sin conexión', { exact: true })).toBeVisible();
  await expect(submitButton(page)).toBeDisabled();
  await expect(field(page, 'Nombres')).toHaveValue('Ana María');
  await expect(field(page, 'Contraseña')).toHaveValue(PASSWORD);
  await context.setOffline(false);
  await expect(page.getByText('Sin conexión', { exact: true })).toBeHidden();
  await expect(submitButton(page)).toBeEnabled();
});

test('HU-CUE-001 · Límite superado', async ({ page }) => {
  await mockApiError(page, 429, 'rate_limited', { retryAfter: 120 });
  await fillForm(page);
  await submitButton(page).click();
  await expect(page.getByRole('alert')).toContainText('Intenta de nuevo en 2 min');
  await expect(page.getByRole('alert')).toBeFocused();
});

test('HU-CUE-001 · Error inesperado con código de soporte', async ({ page }) => {
  const sent = watchRegistrations(page);
  await mockApiError(page, 500, 'internal_error');
  await fillForm(page);
  await submitButton(page).click();
  await expect(page.getByRole('alert')).toContainText(
    `No pudimos crear tu cuenta. Intenta de nuevo. Código: ${REQUEST_ID}`,
  );
  await expect(field(page, 'Nombres')).toHaveValue('Ana María');
  await expect(field(page, 'Correo')).toHaveValue('ana@correo.com');
  await expect(field(page, 'Contraseña')).toHaveValue('');
  await expect(field(page, 'Repite la contraseña')).toHaveValue('');
  const stored = await page.evaluate(() =>
    JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), history.state]),
  );
  expect(stored).not.toContain(PASSWORD);

  // Con la misma contraseña continúa el mismo intento: la API solo pide la sesión.
  await mockCreated(page);
  await fillPassword(page);
  await submitButton(page).click();
  await expect(page).toHaveURL('/');
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
});

test('HU-CUE-001 · Con otra contraseña después de un error empieza un intento nuevo', async ({
  page,
}) => {
  const sent = watchRegistrations(page);
  await mockApiError(page, 500, 'internal_error');
  await fillForm(page);
  await submitButton(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await mockCreated(page);
  await fillPassword(page, 'sol amarillo de julio');
  await submitButton(page).click();
  await expect(page).toHaveURL('/');
  expect(sent[1]?.key).not.toBe(sent[0]?.key);
  expect(sent[1]?.body['turnstileToken']).toBe('ficha-2');
});

test('HU-CUE-001 · Se corta la conexión durante el envío', async ({ page }) => {
  const sent = watchRegistrations(page);
  await page.route(API, (route) => route.abort('connectionreset'));
  await fillForm(page);
  await submitButton(page).click();
  await expect(page.getByRole('alert')).toContainText('No pudimos conectarnos');
  await expect(field(page, 'Contraseña')).toHaveValue(PASSWORD);
  await mockCreated(page);
  await submitButton(page).click();
  await expect(page).toHaveURL('/');
  expect(sent.at(-1)).toEqual(sent[0]);
});

for (const [code, status, message] of [
  ['captcha_failed', 403, 'La comprobación de seguridad no pasó'],
  ['request_in_progress', 409, 'Tu cuenta todavía se está creando'],
  ['idempotency_key_reused', 409, 'Tus datos cambiaron durante el envío'],
] as const) {
  test(`HU-CUE-001 · La API responde ${code}`, async ({ page }) => {
    await mockApiError(page, status, code);
    await fillForm(page);
    await submitButton(page).click();
    await expect(page.getByRole('alert')).toContainText(message);
    await expect(submitButton(page)).toBeEnabled();
  });
}

test('HU-CUE-001 · La API rechaza un campo', async ({ page }) => {
  await mockApiError(page, 400, 'validation_failed', { fields: ['phone'] });
  await fillForm(page);
  await submitButton(page).click();
  await expect(page.locator('#phoneNumber-error')).toHaveText('Revisa este dato');
  await expect(page.getByRole('region', { name: 'Revisa estos datos' })).toBeFocused();
  await expect(page.getByRole('alert')).toContainText(REQUEST_ID);
});

test('HU-CUE-001 · Una respuesta que no es de la API', async ({ page }) => {
  await mockApi(page, 502, '<h1>Bad gateway</h1>');
  await fillForm(page);
  await submitButton(page).click();
  await expect(page.getByRole('alert')).toContainText('No pudimos crear tu cuenta');
  await expect(field(page, 'Contraseña')).toHaveValue('');
});

test('HU-CUE-001 · La sesión no se pudo abrir', async ({ page }) => {
  const sent = watchRegistrations(page);
  await page.route('**/auth/v1/user', (route) => route.abort());
  await fillForm(page);
  await submitButton(page).click();
  await expect(page.getByRole('alert')).toContainText('Tu cuenta ya está creada', {
    timeout: 10_000,
  });
  await page.unroute('**/auth/v1/user');
  await page.route('**/auth/v1/user', (route) =>
    route.fulfill({
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*, authorization',
      },
      json: { id: 'u1' },
    }),
  );
  await submitButton(page).click();
  await expect(page).toHaveURL('/');
  expect(sent[1]).toEqual(sent[0]);
});

test('HU-CUE-001 · Turnstile no carga', async ({ page }) => {
  await page.route(TURNSTILE, (route) => route.abort());
  await page.reload();
  const box = page.getByTestId('turnstile');
  await expect(box).toContainText('No pudimos cargar la comprobación de seguridad');
  await fillForm(page);
  await submitButton(page).click();
  await expect(page.getByRole('alert')).toContainText('Falta la comprobación de seguridad');
  await page.unroute(TURNSTILE);
  await page.route(TURNSTILE, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.turnstile = { render(_, o) { setTimeout(() => o.callback('ficha'), 0); return 'w'; }, reset() {}, remove() {} };`,
    }),
  );
  await box.getByRole('button', { name: 'Reintentar' }).click();
  await expect(box).toContainText('Comprobación de seguridad lista');
  await accept(page);
  await submitButton(page).click();
  await expect(page).toHaveURL('/');
});
