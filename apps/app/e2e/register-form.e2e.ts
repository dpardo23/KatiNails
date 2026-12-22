import {
  accept,
  acceptLegal,
  expect,
  field,
  fillForm,
  fillPassword,
  fulfillJson,
  PWNED,
  submitButton,
  test,
  watchRegistrations,
} from './support/register.ts';

// Huella SHA-1 de "password", sin sus 5 primeros caracteres.
const BREACHED_SUFFIX = '1E4C9B93F3F0682250B6CF8331B7EE68FD8';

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
  await expect(page.getByRole('checkbox')).toHaveCount(5);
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
  await expect(nameError).toHaveText('Solo letras y espacios');
  await expect(nameError.locator('svg')).toBeVisible();
  await expect(nameError.locator('p')).toHaveCSS('color', 'oklch(0.47 0.156 25)'); // --color-danger
  await expect(page.locator('#phoneNumber-error')).toHaveText('Escribe tu celular');

  const summary = page.getByRole('region', { name: 'Revisa estos datos' });
  await expect(summary).toBeFocused();
  await expect(summary.getByRole('link')).toHaveText([
    'Nombres: Solo letras y espacios',
    'Apellido materno: Escribe al menos un apellido',
    'Celular: Escribe tu celular',
    'Correo: Escribe tu correo',
    'Contraseña: Usa 8 caracteres o más',
    'Tu edad: Elige una opción de edad',
  ]);
  await summary.getByRole('link', { name: /^Celular/ }).click();
  await expect(field(page, 'Celular')).toBeFocused();
  await summary.getByRole('link', { name: /^Tu edad/ }).click();
  await expect(page.getByRole('radio').first()).toBeFocused();
});

test('HU-CUE-001 · Validación en línea al salir del campo', async ({ page }) => {
  await field(page, 'Nombres').fill('Ana2');
  await expect(page.locator('#firstNames-error')).toBeEmpty();
  await field(page, 'Apellido paterno').focus();
  await expect(page.locator('#firstNames-error')).toHaveText('Solo letras y espacios');
});

test('HU-CUE-001 · Un campo se revisa de nuevo cuando cambia otro del que depende', async ({
  page,
}) => {
  await field(page, 'Apellido paterno').focus();
  await field(page, 'Apellido materno').focus();
  await expect(page.locator('#maternalLastName-error')).toBeEmpty();
  await field(page, 'Celular').focus();
  await expect(page.locator('#maternalLastName-error')).toHaveText('Escribe al menos un apellido');
  await field(page, 'Apellido paterno').fill('Pérez');
  await expect(page.locator('#maternalLastName-error')).toBeEmpty();

  await fillPassword(page, 'marisol y la luna');
  await field(page, 'Correo').focus();
  await expect(page.locator('#password-error')).toBeEmpty();
  await field(page, 'Nombres').fill('Marisol');
  await expect(page.locator('#password-error')).toHaveText(/^No uses tu nombre/);
});

test('HU-CUE-001 · Selector de país del celular', async ({ page }) => {
  const country = field(page, 'País');
  await expect(country.locator('option:checked')).toHaveText('+591 Bolivia');
  await expect(field(page, 'Celular')).toHaveAttribute('type', 'tel');
  await expect(field(page, 'Celular')).toHaveAttribute('inputmode', 'numeric');
  await expect(page.locator('#phoneNumber-hint')).toHaveText('Por ejemplo: 71234567');

  await field(page, 'Celular').fill('71234567');
  await field(page, 'Correo').focus();
  await expect(page.locator('#phoneNumber-error')).toBeEmpty();
  await country.selectOption('AR');
  await expect(page.locator('#phoneNumber-hint')).toHaveText('Por ejemplo: 9 11 2345 6789');
  await expect(page.locator('#phoneNumber-error')).toHaveText(
    'Revisa el número: debe tener el formato de tu país',
  );
  await field(page, 'Celular').fill('9 11 2345 6789');
  await expect(page.locator('#phoneNumber-error')).toBeEmpty();
});

test('HU-CUE-001 · Ayudas de la contraseña', async ({ page }) => {
  const password = field(page, 'Contraseña');
  const length = page.getByRole('listitem').filter({ hasText: '8 caracteres o más' });
  await expect(page.getByText(/Usa una frase fácil de recordar/)).toBeVisible();
  await expect(length).toContainText('pendiente');
  await password.fill('luna');
  await expect(page.getByText(/Fortaleza: débil. Prueba con una frase/)).toBeVisible();
  await password.fill('luna verde de enero');
  await expect(length).toContainText('cumplido');
  await expect(page.getByText('Fortaleza: fuerte')).toBeVisible();

  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Ocultar contraseña' }).click();
  await expect(password).toHaveAttribute('type', 'password');

  await field(page, 'Repite la contraseña').fill('luna roja');
  await password.focus();
  await expect(page.locator('#passwordConfirm-error')).toHaveText('Las contraseñas no coinciden');
  await field(page, 'Repite la contraseña').fill('luna verde de enero');
  await expect(page.locator('#passwordConfirm-error')).toBeEmpty();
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
  await fillPassword(page, 'password');
  await field(page, 'Correo').focus();
  await expect(page.locator('#password-error')).toHaveText(
    'Esta contraseña apareció en una filtración. Elige otra',
  );
  expect(asked.at(-1)).toEqual({
    url: 'https://api.pwnedpasswords.com/range/5BAA6',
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
  await fillPassword(page, 'password');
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
    if (route.request().url().endsWith('/5BAA6')) await wait;
    await fulfillJson(route, 200, {});
  });
  await field(page, 'Contraseña').fill('password');
  await field(page, 'Correo').focus();
  await field(page, 'Contraseña').fill('luna verde de enero');
  await field(page, 'Correo').focus();
  release();
  await expect(page.locator('#password-error')).toBeEmpty();
});
