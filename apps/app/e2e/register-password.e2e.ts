import {
  accept,
  expect,
  field,
  fillForm,
  fillPassword,
  nextButton,
  openRegister,
  PWNED,
  question,
  reachFinish,
  reachPassword,
  skipCode,
  submitButton,
  test,
  watchRegistrations,
} from './support/register.ts';

// cspell:ignore Ssssss marisol

// Cumple las reglas, y las pruebas simulan que se filtró. Huella SHA-1 partida en 5 caracteres y el resto.
const BREACHED = 'Luna2026!';
const BREACHED_PREFIX = 'B6E3D';
const BREACHED_SUFFIX = 'B2FDCA55007F549A7C324D8C5425E1F4143';

test.beforeEach(async ({ page }) => {
  await openRegister(page);
});

test('HU-CUE-001 · La contraseña se revisa de nuevo cuando cambia el nombre', async ({ page }) => {
  await reachFinish(page, 'marisol y la luna');
  for (const previous of ['Crea tu contraseña', '¿Cuál es tu correo?', '¿Cómo te llamas?']) {
    await page.getByRole('button', { name: 'Atrás' }).click();
    await expect(question(page, previous)).toBeVisible();
  }
  await field(page, 'Nombres').fill('Marisol');
  await nextButton(page).click();
  await expect(field(page, 'Contraseña')).toBeFocused();
  await expect(page.locator('#password-error')).toHaveText(/^No uses tu nombre/);
});

test('HU-CUE-001 · Barra de la contraseña', async ({ page }) => {
  await reachPassword(page);
  const password = field(page, 'Contraseña');
  const status = page.locator('#password-status');
  const lit = page.getByTestId('password-bar').locator('[data-lit=true]');
  await expect(lit).toHaveCount(0);
  await password.fill('luna');
  await expect(lit).toHaveCount(1);
  await expect(status).toHaveText('Falta: 8 caracteres, una mayúscula, un número y un símbolo');
  for (const ready of ['Luna2026!', 'luna verde de enero']) {
    await password.fill(ready);
    await expect(lit).toHaveCount(5);
    await expect(status).toHaveText('Contraseña lista');
  }

  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Ocultar contraseña' }).click();
  await expect(password).toHaveAttribute('type', 'password');
});

test('HU-CUE-001 · Contraseña repetida o en secuencia', async ({ page }) => {
  await reachPassword(page);
  const password = field(page, 'Contraseña');
  const status = page.locator('#password-status');
  const lit = page.getByTestId('password-bar').locator('[data-lit=true]');
  for (const [value, message] of [
    ['Ssssss1!', 'No repitas el mismo carácter 4 veces seguidas'],
    ['Luna1234!', 'Evita secuencias como 1234 o abcd'],
  ] as const) {
    await password.fill(value);
    await expect(status).toHaveText(message);
    await expect(lit).toHaveCount(4);
  }
  // Al salir es un error, y el mensaje no se repite.
  await password.blur();
  await expect(page.locator('#password-error')).toHaveText('Evita secuencias como 1234 o abcd');
  await expect(status).toBeEmpty();
});

test('HU-CUE-001 · Contraseña demasiado larga', async ({ page }) => {
  await reachPassword(page);
  const long = 'luna verde '.repeat(7).slice(0, 70);
  await field(page, 'Contraseña').fill(long);
  await expect(field(page, 'Contraseña')).toHaveValue(long);
  await expect(page.locator('#password-status')).toHaveText(
    'Usa 64 caracteres o menos. Te sobran 6',
  );
});

test('HU-CUE-001 · Contraseña filtrada', async ({ page }) => {
  const sent = watchRegistrations(page);
  const asked: { url: string; padding: string | undefined }[] = [];
  await page.route(PWNED, async (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      asked.push({ url: request.url(), padding: request.headers()['add-padding'] });
    }
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: `${BREACHED_SUFFIX}:42`,
    });
  });
  await reachPassword(page);
  await fillPassword(page, BREACHED);
  await field(page, 'Contraseña').blur();
  await expect(page.locator('#password-error')).toHaveText(
    'Esta contraseña apareció en una filtración. Elige otra',
  );
  expect(asked.at(-1)).toEqual({
    url: `https://api.pwnedpasswords.com/range/${BREACHED_PREFIX}`,
    padding: 'true',
  });
  await nextButton(page).click();
  await expect(field(page, 'Contraseña')).toBeFocused();
  expect(sent).toHaveLength(0);
});

test('HU-CUE-001 · Contraseña filtrada que se descubre al continuar', async ({ page }) => {
  const sent = watchRegistrations(page);
  await page.route(PWNED, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: `${BREACHED_SUFFIX}:42`,
    });
  });
  await reachPassword(page);
  await fillPassword(page, BREACHED);
  await nextButton(page).click();
  await expect(nextButton(page)).toBeDisabled();
  await expect(page.locator('#password-error')).toHaveText(/filtración/);
  await expect(field(page, 'Contraseña')).toBeFocused();
  expect(sent).toHaveLength(0);
});

test('HU-CUE-001 · Have I Been Pwned no responde', async ({ page }) => {
  // Nunca contesta: la app deja de esperar a los 3 s.
  await page.route(PWNED, () => undefined);
  await fillForm(page);
  await submitButton(page).click();
  await skipCode(page);
  await expect(page).toHaveURL('/', { timeout: 10_000 });
});

test('HU-CUE-001 · Una respuesta de Have I Been Pwned que llega tarde no marca otra contraseña', async ({
  page,
}) => {
  let release: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => (release = resolve));
  await page.route(PWNED, async (route) => {
    if (route.request().url().endsWith(`/${BREACHED_PREFIX}`)) await wait;
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: `${BREACHED_SUFFIX}:42`,
    });
  });
  await reachPassword(page);
  await field(page, 'Contraseña').fill(BREACHED);
  await field(page, 'Contraseña').blur();
  await field(page, 'Contraseña').fill('luna verde de enero');
  await field(page, 'Contraseña').blur();
  const answered = page.waitForResponse((response) => response.url().endsWith(BREACHED_PREFIX));
  release();
  await answered;
  await page.waitForTimeout(300);
  await expect(page.locator('#password-error')).toBeEmpty();
});

test('HU-CUE-001 · Contraseña filtrada que se descubre al enviar', async ({ page }) => {
  const sent = watchRegistrations(page);
  // Al continuar no hay respuesta; al enviar, sí.
  await page.route(PWNED, (route) => route.abort());
  await reachFinish(page, BREACHED);
  await page.route(PWNED, (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: `${BREACHED_SUFFIX}:42`,
    }),
  );
  await page.getByRole('radio', { name: 'Soy mayor de 18 años' }).check();
  await accept(page);
  await submitButton(page).click();
  await expect(page.locator('#password-error')).toHaveText(/filtración/);
  await expect(field(page, 'Contraseña')).toBeFocused();
  expect(sent).toHaveLength(0);
});
