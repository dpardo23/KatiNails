import type { Page } from '@playwright/test';
import { chooseAccount, googleSlot } from './support/google.ts';
import {
  adult,
  alertOf,
  completeStep,
  country,
  mockNewAccount,
  mockProfileCreated,
  mockProfileExists,
  ONBOARDING,
  ONBOARDING_PATH,
  openOnboarding,
  signInWithGoogle,
  startButton,
  welcome,
} from './support/google-onboarding.ts';
import { heading, selector, storedLocale, watchSaves } from './support/locale.ts';
import {
  acceptLegal,
  expect,
  field,
  openRegister,
  question,
  SESSION_KEY,
  storeSession,
  test,
} from './support/register.ts';
import { DESIGN, LOGIN_FOR_DESIGN } from './support/session.ts';
import { notice as verifyNotice, watch } from './support/verify-email.ts';

const RESTARTED =
  'Había una cuenta sin verificar con tu correo. Por seguridad la reiniciamos: completa tus datos para empezar';
const PROFILE_PAGE = encodeURIComponent('/profile');
const INTRO = 'Completa tus datos para empezar';
const PHONE_LATER = 'Lo necesitas para reservar. Puedes completarlo después';

/** La sesión de la pestaña se va con ella. Primero sale de la app: si sigue abierta, se recarga sola. */
async function closeBrowser(page: Page) {
  await page.route('**/cerrado', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto('/cerrado');
  await page.evaluate(() => {
    sessionStorage.clear();
  });
}
const homeLink = (page: Page) => page.getByRole('link', { name: 'Katinails, ir al inicio' });

test('HU-CUE-020 · Llega al paso de primera vez', async ({ page }) => {
  await openOnboarding(page);
  await expect(page).toHaveURL(ONBOARDING);
  await expect(welcome(page)).toBeFocused();
  await expect(welcome(page)).toHaveAccessibleDescription(INTRO);
  // Sin su nombre: el título queda en el historial del navegador.
  await expect(page).toHaveTitle('Te damos la bienvenida en Katinails');
  await expect(field(page, 'Nombres')).toHaveValue('Ana');
  await expect(field(page, 'Apellidos')).toHaveValue('Pérez');
  await field(page, 'Nombres').fill('Ana María');
  await field(page, 'Apellidos').fill('Pérez Rojas');
  await expect(page.getByText(PHONE_LATER, { exact: true })).toBeVisible();
  await expect(field(page, 'Celular')).toHaveAccessibleDescription(PHONE_LATER);
  await expect(field(page, 'Celular')).toHaveValue('');
  await expect(country(page).locator('option:checked')).toHaveText('+591 Bolivia');

  const sent = watch(page, ONBOARDING_PATH);
  await mockProfileCreated(page);
  await field(page, 'Celular').fill('7123 4567');
  await completeStep(page);
  await startButton(page).click();
  await expect(page).toHaveURL(DESIGN);
  expect(sent.map(({ body }) => body)).toEqual([
    {
      firstNames: 'Ana María',
      lastNames: 'Pérez Rojas',
      phone: '+59171234567',
      ageDeclaration: 'adult',
      acceptLegal: true,
      locale: 'es',
    },
  ]);
  expect(sent[0]?.headers).toMatchObject({
    authorization: expect.stringMatching(/^Bearer .+\..+\..+$/),
    'idempotency-key': expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
});

test('HU-CUE-020 · También desde el registro', async ({ page }) => {
  await openOnboarding(page, { path: '/register' });
  await expect(page).toHaveURL('/complete-profile');
  await expect(welcome(page)).toBeFocused();
});

test('HU-CUE-020 · Google no entregó apellidos', async ({ page }) => {
  await openOnboarding(page, { names: { given_name: 'José' } });
  await expect(welcome(page, 'Te damos la bienvenida, José')).toBeVisible();
  await expect(field(page, 'Apellidos')).toHaveValue('');
  await completeStep(page);
  await startButton(page).click();
  await expect(page.locator('#lastNames-error')).toHaveText('Escribe tus apellidos');
  await expect(field(page, 'Apellidos')).toBeFocused();
});

test('HU-CUE-020 · Google no entregó ningún nombre', async ({ page }) => {
  await openOnboarding(page, { names: {} });
  await expect(welcome(page, 'Te damos la bienvenida')).toBeVisible();
  await expect(field(page, 'Nombres')).toHaveValue('');
});

test('HU-CUE-020 · Aviso de cuenta reiniciada', async ({ page }) => {
  await openOnboarding(page, { isRestarted: true });
  const notice = page.getByText(RESTARTED, { exact: true });
  await expect(notice).toBeVisible();
  // Recibe el foco al llegar: el lector lee el título y, con él, el aviso.
  await expect(welcome(page)).toBeFocused();
  await expect(welcome(page)).toHaveAccessibleDescription(RESTARTED);
  await expect(page.getByText(INTRO, { exact: true })).toHaveCount(0);
  const isBeforeFields = await notice.evaluate((element) => {
    const first = document.getElementById('firstNames');
    return Boolean(
      first && element.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
  expect(isBeforeFields).toBe(true);
  await page.reload();
  await expect(notice).toBeVisible();

  // Sin reinicio no aparece.
  await closeBrowser(page);
  await openOnboarding(page);
  await expect(page.getByText(INTRO, { exact: true })).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test('HU-CUE-020 · Casillas sin marcar', async ({ page }) => {
  await openOnboarding(page);
  await expect(page.getByRole('radio')).toHaveCount(2);
  for (const age of await page.getByRole('radio').all()) await expect(age).not.toBeChecked();
  await expect(acceptLegal(page)).not.toBeChecked();
  await expect(startButton(page)).toBeDisabled();
  await acceptLegal(page).check();
  await expect(startButton(page)).toBeEnabled();
  await acceptLegal(page).uncheck();
  await expect(startButton(page)).toBeDisabled();
  await acceptLegal(page).check();
  // La edad se pide al enviar.
  await startButton(page).click();
  await expect(page.getByText('Elige una opción de edad')).toBeVisible();
  await expect(adult(page)).toBeFocused();
});

test.describe('HU-CUE-020 · No terminó el paso', () => {
  test('HU-CUE-020 · vuelve a entrar con Google', async ({ page }) => {
    await openOnboarding(page);
    await expect(page).toHaveURL(ONBOARDING);
    await closeBrowser(page);
    await page.goto('/login');
    await signInWithGoogle(page);
    await expect(page).toHaveURL('/complete-profile');
    await expect(welcome(page)).toBeVisible();
  });

  for (const [path, url] of [
    ['/', '/complete-profile'],
    [DESIGN, ONBOARDING],
    ['/profile', `/complete-profile?returnTo=${PROFILE_PAGE}`],
    ['/legal-update', '/complete-profile'],
    [`/login?returnTo=${PROFILE_PAGE}`, `/complete-profile?returnTo=${PROFILE_PAGE}`],
    ['/register', '/complete-profile'],
  ] as const) {
    test(`HU-CUE-020 · con la sesión guardada, ${path} la trae aquí`, async ({ page }) => {
      await openOnboarding(page);
      await page.goto(path);
      await expect(welcome(page)).toBeVisible();
      await expect(page).toHaveURL(url);
      await expect(field(page, 'Apellidos')).toHaveValue('Pérez');
    });
  }

  test('HU-CUE-020 · el inicio, "Atrás" y lo escrito', async ({ page }) => {
    await mockNewAccount(page);
    await openRegister(page, `?${new URLSearchParams({ returnTo: DESIGN }).toString()}`);
    await page.getByRole('link', { name: 'Inicia sesión' }).click();
    await expect(page).toHaveURL(LOGIN_FOR_DESIGN);
    await signInWithGoogle(page);
    await expect(page).toHaveURL(ONBOARDING);
    await field(page, 'Celular').fill('7123');
    // Dos veces: la segunda saldría de la app si la primera hubiera gastado una entrada del historial.
    for (const [name, leave] of [
      ['"Atrás"', () => page.goBack()],
      ['"Atrás" otra vez', () => page.goBack()],
      ['el inicio', () => homeLink(page).click()],
    ] as const) {
      await test.step(name, async () => {
        await leave();
        await page.waitForTimeout(300);
        await expect(page).toHaveURL(ONBOARDING);
        await expect(field(page, 'Celular')).toHaveValue('7123');
      });
    }

    await mockProfileCreated(page);
    await field(page, 'Celular').fill('71234567');
    await completeStep(page);
    await startButton(page).click();
    await expect(page).toHaveURL(DESIGN);
  });

  test('HU-CUE-020 · sin lo guardado en el teléfono, la base dice que falta', async ({ page }) => {
    await openOnboarding(page);
    await page.evaluate(() => {
      sessionStorage.removeItem('katinails.onboarding');
    });
    await page.goto('/profile');
    await expect(page).toHaveURL(`/complete-profile?returnTo=${PROFILE_PAGE}`);
    await expect(welcome(page, 'Te damos la bienvenida')).toBeVisible();
  });

  test('HU-CUE-020 · lo terminó en otro teléfono', async ({ page }) => {
    await openOnboarding(page);
    await mockProfileExists(page);
    await page.reload();
    await expect(page).toHaveURL(DESIGN);
    await expect(alertOf(page)).toHaveCount(0);
  });
});

test('HU-CUE-020 · Con perfil, la dirección lleva al inicio', async ({ page }) => {
  await mockProfileExists(page);
  await storeSession(page);
  await page.goto('/complete-profile');
  await expect(page).toHaveURL('/');
  await page.goto(`/complete-profile?returnTo=${PROFILE_PAGE}`);
  await expect(page).toHaveURL('/profile');
});

test('HU-CUE-020 · Una cuenta con correo que perdió su fila no queda encerrada', async ({
  page,
}) => {
  await mockNewAccount(page);
  await storeSession(page);
  await page.goto('/profile');
  await expect(question(page, 'Perfil')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL('/profile');
});

test('HU-CUE-020 · Sin sesión pide entrar', async ({ page }) => {
  await page.goto(ONBOARDING);
  await expect(page).toHaveURL(/^[^?]+\/login\?returnTo=/);
  await expect(googleSlot(page)).toBeVisible();
});

test('HU-CUE-020 · Regreso al paso 5 de la reserva', async ({ page }) => {
  await openOnboarding(page);
  await mockProfileCreated(page, false);
  await completeStep(page);
  const entries = () => page.evaluate(() => history.length);
  const before = await entries();
  await startButton(page).click();
  await expect(page).toHaveURL(DESIGN);
  // El paso no queda en el historial: su lugar lo toma el destino.
  expect(await entries()).toBe(before);
  // Terminó: recargar no la devuelve.
  await mockProfileExists(page);
  await page.reload();
  await expect(question(page, 'Katinails')).toBeVisible();
  await expect(page).toHaveURL(DESIGN);
  await expect(verifyNotice(page)).toHaveCount(0);
});

test('HU-CUE-020 · Enlaces a los documentos', async ({ page, context }) => {
  await openOnboarding(page);
  // Con la sesión que dura, la pestaña nueva también la tiene: igual se pueden leer.
  await page.evaluate(
    (keys) => {
      for (const key of keys) localStorage.setItem(key, sessionStorage.getItem(key) ?? '');
    },
    [SESSION_KEY, 'katinails.onboarding'],
  );
  await field(page, 'Celular').fill('71234567');
  for (const [name, path] of [
    ['Términos y condiciones', '/terms'],
    ['Política de privacidad', '/privacy'],
  ] as const) {
    const opened = context.waitForEvent('page');
    await page.getByRole('link', { name }).click();
    const tab = await opened;
    // La app ya arrancó y no la llevó a otro lado.
    await expect(tab.getByRole('link', { name: 'Katinails, ir al inicio' })).toBeVisible();
    await tab.waitForTimeout(300);
    await expect(tab).toHaveURL(path);
    await tab.close();
  }
  await expect(acceptLegal(page)).not.toBeChecked();
  await expect(field(page, 'Celular')).toHaveValue('71234567');
  await expect(page).toHaveURL(ONBOARDING);
});

test('HU-CUE-020 · El idioma elegido queda en la cuenta al crearla', async ({ page }) => {
  const saves = watchSaves(page);
  await openOnboarding(page);
  await selector(page).selectOption('en');
  await expect(heading(page, 'Welcome, Ana')).toBeVisible();
  // Sin perfil no hay dónde guardarlo: ni se intenta, y al recargar sigue.
  await page.reload();
  await expect(heading(page, 'Welcome, Ana')).toBeVisible();
  await expect(alertOf(page)).toHaveCount(0);
  expect(saves).toEqual([]);

  const sent = watch(page, ONBOARDING_PATH);
  await mockProfileCreated(page);
  await page.getByRole('radio').first().check();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(page).toHaveURL(DESIGN);
  expect(sent[0]?.body).toMatchObject({ locale: 'en' });
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect.poll(async () => (await storedLocale(page)).account?.locale).toBe('en');
  expect(saves).toEqual([]);
});

test('HU-CUE-020 · Al elegir la cuenta en la ventana de Google', async ({ page }) => {
  await mockNewAccount(page, true);
  await page.goto('/login');
  await chooseAccount(page);
  await expect(page).toHaveURL('/complete-profile');
  await expect(page.getByText(RESTARTED, { exact: true })).toBeVisible();
});
