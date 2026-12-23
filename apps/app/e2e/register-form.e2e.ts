import {
  accept,
  acceptLegal,
  expect,
  field,
  fillForm,
  fillPassword,
  PWNED,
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
  await page.goto('/register');
  // La app ya arrancó: otra navegación de la prueba no se cruza con la suya.
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
});

test('HU-CUE-001 · Botón desactivado sin aceptar', async ({ page }) => {
  await expect(submitButton(page)).toBeDisabled();
  await accept(page);
  await expect(submitButton(page)).toBeEnabled();
});

test('HU-CUE-001 · Casillas sin marcar por defecto', async ({ page }) => {
  await expect(page.getByRole('radio')).toHaveCount(2);
  await expect(page.getByRole('checkbox')).toHaveCount(2);
  for (const choice of await page.getByRole('radio').or(page.getByRole('checkbox')).all()) {
    await expect(choice).not.toBeChecked();
  }
});

test('HU-CUE-001 · La edad es un grupo obligatorio', async ({ page }) => {
  const age = page.getByRole('group', { name: 'Tu edad' });
  await expect(age).not.toHaveAttribute('role');
  for (const choice of await age.getByRole('radio').all()) {
    await expect(choice).toHaveJSProperty('required', true);
  }
});

test('HU-CUE-001 · Enlaces a los documentos', async ({ page, context }) => {
  await field(page, 'Nombres').fill('Ana');
  for (const [name, path] of [
    [/Términos y condiciones/, '/terms'],
    [/Política de privacidad/, '/privacy'],
  ] as const) {
    const link = page.getByRole('link', { name });
    await expect(link).toHaveAttribute('href', path);
    const [opened] = await Promise.all([context.waitForEvent('page'), link.click()]);
    await expect(opened).toHaveURL(path);
    await opened.close();
  }
  await expect(acceptLegal(page)).not.toBeChecked();
  await expect(field(page, 'Nombres')).toHaveValue('Ana');
});

test('HU-CUE-001 · Errores campo por campo y en un resumen', async ({ page }) => {
  await field(page, 'Nombres').fill('Ana2');
  await accept(page);
  await submitButton(page).click();

  const nameError = page.locator('#firstNames-error');
  await expect(nameError).toHaveText('El nombre no puede llevar números. Quita el 2');
  await expect(nameError.locator('svg')).toBeVisible();
  await expect(nameError.locator('p')).toHaveCSS('color', 'oklch(0.47 0.156 25)'); // --color-danger
  await expect(page.locator('#email-error')).toHaveText('Escribe tu correo');

  const summary = page.getByRole('region', { name: 'Revisa estos datos' });
  await expect(summary).toBeFocused();
  await expect(summary.getByRole('link')).toHaveText([
    'Nombres: El nombre no puede llevar números. Quita el 2',
    'Apellidos: Escribe tus apellidos',
    'Correo: Escribe tu correo',
    'Contraseña: Falta: 8 caracteres, una minúscula, una mayúscula, un número y un símbolo',
    'Tu edad: Elige una opción de edad',
  ]);
  await summary.getByRole('link', { name: /^Correo/ }).click();
  await expect(field(page, 'Correo')).toBeFocused();
  await summary.getByRole('link', { name: /^Tu edad/ }).click();
  await expect(page.getByRole('radio').first()).toBeFocused();
});

for (const [label, id, value, message] of [
  ['Nombres', 'firstNames', 'Ana2', 'El nombre no puede llevar números. Quita el 2'],
  ['Nombres', 'firstNames', 'Ana@', 'El nombre no puede llevar símbolos. Quita @'],
  ['Nombres', 'firstNames', '<b>', 'El nombre no puede llevar símbolos. Quita < y >'],
  ['Apellidos', 'lastNames', 'Pérez_', 'El apellido no puede llevar símbolos. Quita _'],
  ['Correo', 'email', 'ana.correo.com', 'Al correo le falta la @'],
  ['Correo', 'email', 'ana@correo', 'Revisa el final del correo: falta algo como .com'],
] as const) {
  test(`HU-CUE-001 · El error dice qué está mal: ${value}`, async ({ page }) => {
    const error = page.locator(`#${id}-error`);
    await field(page, label).fill(value);
    await expect(error).toBeEmpty();
    await field(page, 'Contraseña').focus();
    await expect(error).toHaveText(message);
  });
}

test('HU-CUE-001 · El error se actualiza con lo que se escribe', async ({ page }) => {
  await field(page, 'Nombres').fill('Ana2');
  await field(page, 'Correo').focus();
  await field(page, 'Nombres').fill('Ana25');
  await expect(page.locator('#firstNames-error')).toHaveText(/Quita el 2 y 5$/);
  await field(page, 'Nombres').fill('Ana');
  await expect(page.locator('#firstNames-error')).toBeEmpty();
});

test('HU-CUE-001 · Límite de letras', async ({ page }) => {
  const names = field(page, 'Nombres');
  const limit = page.locator('#firstNames-limit');
  await expect(limit).toHaveRole('status');
  await names.fill('a'.repeat(39));
  await expect(page.getByText('39 de 50')).toHaveCount(0);
  await names.fill('a'.repeat(45));
  await expect(page.getByText('45 de 50')).toBeVisible();
  await expect(limit).toBeEmpty();
  await names.pressSequentially('b'.repeat(8));
  await expect(names).toHaveValue('a'.repeat(45) + 'b'.repeat(5));
  await expect(limit).toHaveText('Llegaste al máximo de 50 letras');
});

test('HU-CUE-001 · La contraseña se revisa de nuevo cuando cambia el nombre', async ({ page }) => {
  await fillPassword(page, 'marisol y la luna');
  await field(page, 'Correo').focus();
  await expect(page.locator('#password-error')).toBeEmpty();
  await field(page, 'Nombres').fill('Marisol');
  await expect(page.locator('#password-error')).toHaveText(/^No uses tu nombre/);
});

test('HU-CUE-001 · Barra de la contraseña', async ({ page }) => {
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

test('HU-CUE-001 · Cada dato bien puesto pinta una uña', async ({ page }) => {
  const painted = page
    .getByTestId('nail-art')
    .filter({ visible: true })
    .locator('[data-painted=true]');
  await expect(painted).toHaveCount(0);
  await field(page, 'Nombres').fill('Ana2');
  await expect(painted).toHaveCount(0);
  await field(page, 'Nombres').fill('Ana');
  await expect(painted).toHaveCount(1);
  await fillForm(page);
  await expect(painted).toHaveCount(5);
  await fillPassword(page, 'luna');
  await expect(painted).toHaveCount(4);
});

test('HU-CUE-001 · Contraseña repetida o en secuencia', async ({ page }) => {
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
  await field(page, 'Correo').focus();
  await expect(page.locator('#password-error')).toHaveText('Evita secuencias como 1234 o abcd');
  await expect(status).toBeEmpty();
});

test('HU-CUE-001 · Contraseña demasiado larga', async ({ page }) => {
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
  await fillForm(page);
  await fillPassword(page, BREACHED);
  await field(page, 'Correo').focus();
  await expect(page.locator('#password-error')).toHaveText(
    'Esta contraseña apareció en una filtración. Elige otra',
  );
  expect(asked.at(-1)).toEqual({
    url: `https://api.pwnedpasswords.com/range/${BREACHED_PREFIX}`,
    padding: 'true',
  });
  await submitButton(page).click();
  await expect(page.getByRole('region', { name: 'Revisa estos datos' })).toBeFocused();
  expect(sent).toHaveLength(0);
});

test('HU-CUE-001 · Contraseña filtrada que se descubre al enviar', async ({ page }) => {
  const sent = watchRegistrations(page);
  await page.route(PWNED, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: `${BREACHED_SUFFIX}:42`,
    });
  });
  await fillForm(page);
  await fillPassword(page, BREACHED);
  await submitButton(page).click();
  await expect(page.locator('#password-error')).toHaveText(/filtración/);
  await expect(page.getByRole('region', { name: 'Revisa estos datos' })).toBeFocused();
  expect(sent).toHaveLength(0);
});

test('HU-CUE-001 · Have I Been Pwned no responde', async ({ page }) => {
  // Nunca contesta: la app deja de esperar a los 3 s.
  await page.route(PWNED, () => undefined);
  await fillForm(page);
  await submitButton(page).click();
  await expect(page).toHaveURL('/', { timeout: 10_000 });
});

test.describe('HU-CUE-001 · Mantener sesión iniciada', () => {
  const keepSession = 'Mantener sesión iniciada';
  const places = () => ({
    permanent: localStorage.getItem('katinails.session') !== null,
    temporary: sessionStorage.getItem('katinails.session') !== null,
  });

  test('sin marcar en el navegador: dura hasta cerrarlo', async ({ page }) => {
    await expect(page.getByRole('checkbox', { name: keepSession })).not.toBeChecked();
    await fillForm(page);
    await submitButton(page).click();
    await expect(page).toHaveURL('/');
    expect(await page.evaluate(places)).toEqual({ permanent: false, temporary: true });
  });

  test('marcada en la app instalada: queda guardada', async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query) =>
        original(query.includes('display-mode: standalone') ? 'all' : query);
    });
    await page.reload();
    await expect(page.getByRole('checkbox', { name: keepSession })).toBeChecked();
    await fillForm(page);
    await submitButton(page).click();
    await expect(page).toHaveURL('/');
    expect(await page.evaluate(places)).toEqual({ permanent: true, temporary: false });
  });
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
  await field(page, 'Contraseña').fill(BREACHED);
  await field(page, 'Correo').focus();
  await field(page, 'Contraseña').fill('luna verde de enero');
  await field(page, 'Correo').focus();
  release();
  await expect(page.locator('#password-error')).toBeEmpty();
});
