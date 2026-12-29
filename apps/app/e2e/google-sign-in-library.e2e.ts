// cspell:ignore googleusercontent
import type { Page } from '@playwright/test';
import {
  chooseAccount,
  expectGoogleReady,
  GOOGLE_SCRIPT,
  googleButton,
  googleCalls,
  googleSlot,
  mockGoogleSignedIn,
  openGoogle,
} from './support/google.ts';
import { expectNoAxeProblems, boxOf, settled } from './support/layout.ts';
import { openLogin, signIn } from './support/login.ts';
import {
  expect,
  field,
  hold,
  nextButton,
  openRegister,
  question,
  test,
} from './support/register.ts';
import { expiredDialog, mockLogout, mockRenewalRejected } from './support/session.ts';
import {
  CODE,
  codeField,
  mockVerifyError,
  openDialog,
  openSignedIn,
} from './support/verify-email.ts';

const UNAVAILABLE = 'No pudimos cargar Google. Entra con tu correo o intenta más tarde';

const unavailable = (page: Page) => page.getByText(UNAVAILABLE, { exact: true });

test('HU-CUE-005 · se carga y se configura una vez, también al cambiar de pantalla y de idioma', async ({
  page,
}) => {
  let downloads = 0;
  page.on('request', (request) => {
    if (request.url() === GOOGLE_SCRIPT) downloads += 1;
  });
  await mockGoogleSignedIn(page);
  await openLogin(page);
  await expectGoogleReady(page);
  await page.getByRole('link', { name: 'Crea una' }).click();
  await expect(question(page, '¿Cómo te llamas?')).toBeVisible();
  await expectGoogleReady(page);
  await page.getByRole('combobox').selectOption('en');
  await expect(googleButton(page)).toHaveText('Continue with Google');
  const { initialized } = await googleCalls(page);
  expect([downloads, initialized.length]).toEqual([1, 1]);
  expect(initialized[0]?.client_id).toMatch(/\.apps\.googleusercontent\.com$/);
  // La respuesta llega a la pantalla que se ve.
  await chooseAccount(page);
  await expect(page).toHaveURL('/');
});

test('HU-CUE-005 · Google no carga', async ({ page }) => {
  await page.route(GOOGLE_SCRIPT, (route) => route.abort());
  await openLogin(page);
  await expect(page.getByRole('status').filter({ hasText: UNAVAILABLE })).toBeVisible();
  await expect(googleSlot(page)).toBeHidden();
  await expect(page.getByText('o', { exact: true })).toBeHidden();
  await expectNoAxeProblems(page);
  await signIn(page);
  await expect(page).toHaveURL('/');
});

for (const [name, url] of [
  ['la biblioteca', GOOGLE_SCRIPT],
  ['el botón', 'https://accounts.google.com/gsi/button*'],
] as const) {
  test(`HU-CUE-005 · Google no carga: ${name} queda sin respuesta`, async ({ page }) => {
    const release = await hold(page, url);
    await page.clock.install();
    await page.goto('/login');
    await expect(googleSlot(page)).toBeVisible();
    await page.clock.runFor(5000);
    await expect(unavailable(page)).toHaveCount(0);
    await page.clock.runFor(6000);
    await expect(unavailable(page)).toBeVisible();
    await expect(googleSlot(page)).toBeHidden();
    release();
    await page.clock.resume();
    await expect(googleButton(page)).toBeVisible();
    await expect(unavailable(page)).toHaveCount(0);
  });
}

test('HU-CUE-005 · Sin conexión', async ({ page, context }) => {
  await openLogin(page);
  await expectGoogleReady(page);
  // El foco queda dentro del botón al perder la conexión.
  await googleButton(page).focus();
  await context.setOffline(true);
  await expect(page.getByText('Sin conexión', { exact: true })).toBeVisible();
  await expect(googleSlot(page)).toHaveAttribute('inert');
  // Ni con el dedo ni con el teclado, tampoco dentro del marco.
  const popups: Page[] = [];
  page.on('popup', (popup) => popups.push(popup));
  await page.keyboard.press('Enter');
  const { x, y, width, height } = await boxOf(googleSlot(page));
  await page.mouse.click(x + width / 2, y + height / 2);
  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).focus();
  for (let press = 0; press < 3; press += 1) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('IFRAME');
  }
  await page.waitForTimeout(300);
  expect(popups).toEqual([]);
  await context.setOffline(false);
  await expect(googleSlot(page)).not.toHaveAttribute('inert');
  await (await openGoogle(page)).close();
  // Es el mismo botón: no hizo falta dibujarlo otra vez.
  expect((await googleCalls(page)).drawn).toHaveLength(1);
});

test('HU-CUE-005 · Sin conexión antes de cargar: al volver, el botón aparece', async ({
  page,
  context,
}) => {
  const release = await hold(page, GOOGLE_SCRIPT);
  await openLogin(page);
  await context.setOffline(true);
  await expect(page.getByText('Sin conexión', { exact: true })).toBeVisible();
  await page.route(GOOGLE_SCRIPT, (route) => route.abort());
  release();
  await page.waitForTimeout(300);
  await expect(unavailable(page)).toHaveCount(0);
  await page.unroute(GOOGLE_SCRIPT);
  await context.setOffline(false);
  await expect(googleButton(page)).toBeVisible();
});

test('HU-CUE-005 · no está en el diálogo de sesión vencida', async ({ page }) => {
  await mockRenewalRejected(page);
  await mockLogout(page);
  await mockVerifyError(page, 401, 'session_expired');
  await openSignedIn(page);
  await openDialog(page);
  await codeField(page).pressSequentially(CODE);
  await expect(expiredDialog(page)).toBeVisible();
  await expect(googleSlot(page)).toHaveCount(0);
});

test('HU-CUE-005 · en el registro va solo en el primer paso', async ({ page }) => {
  await openRegister(page);
  await expectGoogleReady(page);
  await field(page, 'Nombres').fill('Ana');
  await field(page, 'Apellidos').fill('Pérez');
  await nextButton(page).click();
  await expect(question(page, '¿Cuál es tu correo?')).toBeVisible();
  await expect(googleSlot(page)).toHaveCount(0);
  await settled(page);
  await page.goBack();
  await expectGoogleReady(page);
});
