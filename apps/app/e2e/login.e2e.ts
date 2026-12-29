import type { Page } from '@playwright/test';
import {
  fillLogin,
  keepSession,
  loginButton,
  mockSignedIn,
  mockSignInError,
  openLogin,
  SESSIONS,
  signIn,
} from './support/login.ts';
import {
  expect,
  field,
  hold,
  mockApi,
  PASSWORD,
  question,
  REQUEST_ID,
  test,
  TURNSTILE,
} from './support/register.ts';
import { watch } from './support/verify-email.ts';

const alert = (page: Page) => page.getByRole('alert');
/** Cuenta que se ve. El lector de pantalla tiene su propio texto. */
const countdown = (page: Page) => alert(page).locator('p[aria-hidden=true]');

test.beforeEach(async ({ page }) => {
  await openLogin(page);
});

test('HU-CUE-003 · Mensaje con datos incorrectos', async ({ page }) => {
  await mockSignInError(page, 401, 'invalid_credentials');
  const place = await field(page, 'Correo').boundingBox();
  // El mismo error dos veces son dos avisos.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await fillLogin(page, 'otra contraseña mal');
    await loginButton(page).click();
    await expect(alert(page)).toHaveText('Correo o contraseña incorrectos');
    await expect(field(page, 'Contraseña')).toHaveValue('');
    await expect(field(page, 'Correo')).toHaveValue('ana@correo.com');
    await expect(field(page, 'Contraseña')).toBeFocused();
  }
  const box = await alert(page).boundingBox();
  const email = await field(page, 'Correo').boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(email?.y ?? 0);
  // El aviso tiene su lugar: nada se mueve.
  expect(email).toEqual(place);

  await mockSignedIn(page);
  await field(page, 'Contraseña').fill(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/');
});

test('HU-CUE-003 · Mensaje de espera', async ({ page }) => {
  await page.clock.install();
  await openLogin(page);
  const sent = watch(page, '/sessions');
  await mockSignInError(page, 429, 'rate_limited', { retryAfter: 120 });
  await signIn(page);
  await expect(countdown(page)).toHaveText('Intenta de nuevo en 2 min');
  await expect(alert(page)).toBeFocused();
  await expect(loginButton(page)).toBeDisabled();
  await expect(field(page, 'Contraseña')).toHaveValue(PASSWORD);

  // El aviso no vuelve a tomar el foco mientras baja la cuenta.
  await field(page, 'Correo').focus();
  await page.clock.runFor(65_000);
  await expect(countdown(page)).toHaveText(/^Intenta de nuevo en 5\d s$/);
  await expect(field(page, 'Correo')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(loginButton(page)).toBeDisabled();
  await page.clock.runFor(60_000);
  await expect(alert(page)).toHaveCount(0);
  await expect(loginButton(page)).toBeEnabled();
  await expect(field(page, 'Correo')).toBeFocused();
  expect(sent).toHaveLength(1);
});

test('HU-CUE-003 · Espera en segundos', async ({ page }) => {
  await page.clock.install();
  await openLogin(page);
  await mockSignInError(page, 429, 'rate_limited', { retryAfter: 30 });
  await signIn(page);
  const spoken = alert(page).locator('p.sr-only');
  await expect(countdown(page)).toHaveText(/^Intenta de nuevo en (30|29) s$/);
  await expect(spoken).toHaveText('Intenta de nuevo en 30 s');
  await page.clock.runFor(10_000);
  await expect(countdown(page)).toHaveText(/^Intenta de nuevo en (20|1\d) s$/);
  // El lector de pantalla no lee cada segundo.
  await expect(spoken).toHaveText('Intenta de nuevo en 30 s');
  // Con la hora del teléfono atrasada, la cuenta sigue.
  await page.clock.setSystemTime(Date.now() - 86_400_000);
  await page.clock.runFor(21_000);
  await expect(loginButton(page)).toBeEnabled();
  // El aviso tenía el foco y ya no está: pasa al botón, que otra vez responde.
  await expect(loginButton(page)).toBeFocused();
});

test.describe('HU-CUE-003 · Mantener sesión iniciada por defecto', () => {
  const places = () => ({
    permanent: localStorage.getItem('katinails.session') !== null,
    temporary: sessionStorage.getItem('katinails.session') !== null,
  });

  test('HU-CUE-003 · en el navegador, sin marcar', async ({ page }) => {
    await expect(keepSession(page)).not.toBeChecked();
    await signIn(page);
    await expect(page).toHaveURL('/');
    expect(await page.evaluate(places)).toEqual({ permanent: false, temporary: true });
  });

  test('HU-CUE-003 · en la app instalada, marcada', async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query) =>
        original(query.includes('display-mode: standalone') ? 'all' : query);
    });
    await page.reload();
    await expect(keepSession(page)).toBeChecked();
    await signIn(page);
    await expect(page).toHaveURL('/');
    expect(await page.evaluate(places)).toEqual({ permanent: true, temporary: false });
  });
});

test('HU-CUE-003 · Enlaces de la pantalla', async ({ page }) => {
  await openLogin(page, `?returnTo=${encodeURIComponent('/?design=flores')}`);
  await field(page, 'Correo').fill('ana@correo.com');
  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
  await expect(page).toHaveURL(`/recover?returnTo=${encodeURIComponent('/?design=flores')}`);
  // El correo va en memoria: el historial se guarda en disco.
  const stored = await page.evaluate(() =>
    JSON.stringify([history.state, Object.entries(localStorage), Object.entries(sessionStorage)]),
  );
  expect(stored).not.toContain('ana@correo.com');
  await page.goBack();
  await expect(field(page, 'Correo')).toHaveValue('ana@correo.com');

  await expect(page.locator('form')).toContainText('¿No tienes cuenta? Crea una');
  await page.getByRole('link', { name: 'Crea una' }).click();
  await expect(question(page, '¿Cómo te llamas?')).toBeVisible();
  const { pathname, searchParams } = new URL(page.url());
  expect(pathname).toBe('/register');
  expect(searchParams.get('returnTo')).toBe('/?design=flores');
});

test('HU-CUE-003 · Doble toque', async ({ page }) => {
  const sent = watch(page, '/sessions');
  const release = await hold(page, SESSIONS);
  await fillLogin(page);
  // Los dos toques llegan antes de que la pantalla se vuelva a dibujar.
  await loginButton(page).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page.getByRole('button', { name: 'Entrando…' })).toBeDisabled();
  await expect.poll(() => sent.length).toBe(1);
  release();
  await expect(page).toHaveURL('/');
  expect(sent).toHaveLength(1);
  expect(sent[0]?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  expect(sent[0]?.body).toEqual({
    email: 'ana@correo.com',
    password: PASSWORD,
    keepSession: false,
    turnstileToken: 'ficha-1',
  });
});

test('HU-CUE-003 · Sin conexión', async ({ page, context }) => {
  await field(page, 'Correo').fill('ana@correo.com');
  await context.setOffline(true);
  await expect(page.getByText('Sin conexión', { exact: true })).toBeVisible();
  await expect(loginButton(page)).toBeDisabled();
  await expect(field(page, 'Correo')).toHaveValue('ana@correo.com');
  await context.setOffline(false);
  await expect(loginButton(page)).toBeEnabled();
});

test('HU-CUE-003 · Error inesperado', async ({ page }) => {
  const place = await field(page, 'Correo').boundingBox();
  await mockSignInError(page, 500, 'internal_error');
  await signIn(page);
  await expect(alert(page)).toHaveText(
    `No pudimos iniciar tu sesión. Intenta de nuevo. Código: ${REQUEST_ID}`,
  );
  await expect(alert(page)).toBeFocused();
  // Va junto al botón: los campos no se mueven.
  expect(await field(page, 'Correo').boundingBox()).toEqual(place);
});

test('HU-CUE-003 · Error inesperado: una respuesta que no es de la API', async ({ page }) => {
  await mockApi(page, 502, '<h1>Bad gateway</h1>', SESSIONS);
  await signIn(page);
  await expect(alert(page)).toHaveText('No pudimos iniciar tu sesión. Intenta de nuevo.');
});

test('HU-CUE-003 · Error inesperado: la sesión no se pudo abrir', async ({ page }) => {
  await mockApi(page, 503, { msg: 'x' }, '**/auth/v1/user');
  await signIn(page);
  await expect(alert(page)).toHaveText(
    `No pudimos iniciar tu sesión. Intenta de nuevo. Código: ${REQUEST_ID}`,
  );
  await expect(page).toHaveURL('/login');
});

test('HU-CUE-003 · Sin red al comprobar la sesión, avisa de la conexión', async ({ page }) => {
  await page.route('**/auth/v1/user', (route) => route.abort(), { times: 1 });
  await signIn(page);
  await expect(alert(page)).toContainText('No pudimos conectarnos. Revisa tu conexión');
  await expect(page).toHaveURL('/login');
  await loginButton(page).click();
  await expect(page).toHaveURL('/');
});

test('HU-CUE-003 · Sin respuesta, el reintento repite la llave', async ({ page }) => {
  const sent = watch(page, '/sessions');
  await page.route(SESSIONS, (route) => route.abort('connectionreset'));
  await signIn(page);
  await expect(alert(page)).toContainText('No pudimos conectarnos');
  await mockSignedIn(page);
  await loginButton(page).click();
  await expect(page).toHaveURL('/');
  expect(sent).toHaveLength(2);
  expect(sent[1]?.body).toEqual(sent[0]?.body);
  expect(sent[1]?.headers['idempotency-key']).toBe(sent[0]?.headers['idempotency-key']);
});

test('HU-CUE-003 · Tras una comprobación fallida, el reintento pide otra ficha', async ({
  page,
}) => {
  const sent = watch(page, '/sessions');
  await mockSignInError(page, 400, 'captcha_failed');
  await signIn(page);
  await expect(alert(page)).toHaveText(
    'No pudimos comprobar que no eres un robot. Intenta de nuevo',
  );
  await mockSignedIn(page);
  await loginButton(page).click();
  await expect(page).toHaveURL('/');
  expect(sent.map(({ body }) => (body as { turnstileToken: string }).turnstileToken)).toEqual([
    'ficha-1',
    'ficha-2',
  ]);
  expect(sent[1]?.headers['idempotency-key']).not.toBe(sent[0]?.headers['idempotency-key']);
});

test('HU-CUE-003 · Datos que faltan', async ({ page }) => {
  const sent = watch(page, '/sessions');
  await loginButton(page).click();
  await expect(page.locator('#email-error')).toHaveText('Escribe tu correo');
  await expect(page.locator('#password-error')).toHaveText('Escribe tu contraseña');
  await expect(field(page, 'Correo')).toBeFocused();
  await page.keyboard.type('ana@correo.com');
  await expect(page.locator('#email-error')).toBeEmpty();
  expect(sent).toHaveLength(0);
});

test('HU-CUE-003 · Un dato que falta reemplaza el aviso anterior', async ({ page }) => {
  await mockSignInError(page, 401, 'invalid_credentials');
  await signIn(page);
  await expect(alert(page)).toHaveText('Correo o contraseña incorrectos');
  await loginButton(page).click();
  await expect(field(page, 'Contraseña')).toHaveAccessibleDescription('Escribe tu contraseña');
  await expect(alert(page)).toHaveCount(0);
});

test('HU-CUE-003 · Turnstile no mueve el formulario al cargar', async ({ page }) => {
  const release = await hold(page, TURNSTILE);
  await page.reload({ waitUntil: 'commit' });
  await expect(page.getByText('Haciendo una comprobación de seguridad…')).toBeVisible();
  const before = await loginButton(page).boundingBox();
  release();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  expect(await loginButton(page).boundingBox()).toEqual(before);
});
