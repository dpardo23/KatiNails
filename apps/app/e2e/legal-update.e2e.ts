import type { Page } from '@playwright/test';
import {
  ACCEPTANCES,
  acceptPrivacy,
  acceptTerms,
  DESIGN,
  later,
  LEGAL_UPDATE,
  mockAccepted,
  mockAcceptError,
  mockPending,
  NEWER_TERMS,
  openLegalUpdate,
  PENDING,
  PRIVACY,
  submit,
  TERMS,
  termsTitle,
} from './support/legal-update.ts';
import {
  expect,
  hold,
  mockApi,
  question,
  REQUEST_ID,
  storeSession,
  test,
} from './support/register.ts';
import { seenTexts, watchTexts } from './support/seen-texts.ts';
import { watch } from './support/verify-email.ts';

const PATH = '/legal-acceptances';
const alertOf = (page: Page) => page.getByRole('alert');

test('HU-CUE-008 · Resumen de los cambios', async ({ page, context }) => {
  await openLegalUpdate(page);
  await expect(termsTitle(page)).toBeFocused();
  await expect(page).toHaveTitle('Actualizamos nuestros Términos en Katinails');
  await expect(page.getByText('Vigente desde el 15 ene 2027', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Qué cambió' })).toBeVisible();
  await expect(page.getByRole('list').getByRole('listitem')).toHaveText(TERMS.summary.es);

  await context.route('**/terms', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Términos</title>' }),
  );
  const link = page.getByRole('link', { name: 'Leer el documento completo' });
  await expect(link).toHaveAccessibleName(/\(se abre en otra pestaña\)$/);
  const opened = context.waitForEvent('page');
  await link.click();
  await expect(await opened).toHaveURL('/terms');
  await expect(page).toHaveURL(LEGAL_UPDATE);
});

test('HU-CUE-008 · Casilla sin marcar', async ({ page }) => {
  await mockAccepted(page);
  const sent = watch(page, PATH);
  await openLegalUpdate(page);
  await expect(acceptTerms(page)).not.toBeChecked();
  await expect(submit(page)).toBeDisabled();
  await acceptTerms(page).check();
  await expect(submit(page)).toBeEnabled();
  await acceptTerms(page).uncheck();
  await expect(submit(page)).toBeDisabled();
  await acceptTerms(page).check();
  await submit(page).click();
  await expect(page).toHaveURL(DESIGN);
  expect(sent.map(({ body }) => body)).toEqual([
    { documents: [{ document: 'terms', version: '3.1.0' }] },
  ]);
  expect(sent[0]?.headers).toMatchObject({
    authorization: expect.stringMatching(/^Bearer .+\..+\..+$/),
    'idempotency-key': expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
});

test('HU-CUE-008 · Puede seguir usando la app sin aceptar', async ({ page }) => {
  const sent = watch(page, PATH);
  await openLegalUpdate(page);
  await later(page).click();
  await expect(page).toHaveURL(DESIGN);
  // Otra visita lee de nuevo y la muestra otra vez.
  await page.goto(LEGAL_UPDATE);
  await expect(termsTitle(page)).toBeVisible();
  expect(sent).toHaveLength(0);
});

test('HU-CUE-008 · Versión desactualizada', async ({ page }) => {
  await mockAcceptError(page, 409, 'legal_version_outdated');
  const sent = watch(page, PATH);
  await openLegalUpdate(page);
  await acceptTerms(page).check();
  await mockPending(page, [NEWER_TERMS]);
  await submit(page).click();
  await expect(alertOf(page)).toHaveText(
    'Mientras leías publicamos una versión más nueva. Revisa los cambios y acéptala para seguir',
  );
  await expect(alertOf(page)).toBeFocused();
  await expect(page.getByRole('listitem')).toHaveText(NEWER_TERMS.summary.es);
  await expect(acceptTerms(page)).not.toBeChecked();
  await expect(submit(page)).toBeDisabled();

  await mockAccepted(page, [NEWER_TERMS]);
  await acceptTerms(page).check();
  await submit(page).click();
  await expect(page).toHaveURL(DESIGN);
  expect(sent[1]?.body).toEqual({ documents: [{ document: 'terms', version: '3.2.0' }] });
  expect(sent[1]?.headers['idempotency-key']).not.toBe(sent[0]?.headers['idempotency-key']);
});

test('HU-CUE-008 · Versión desactualizada: lo marcado mientras se relee no vale para la nueva', async ({
  page,
}) => {
  await mockAcceptError(page, 409, 'legal_version_outdated');
  await openLegalUpdate(page);
  await acceptTerms(page).check();
  await mockPending(page, [NEWER_TERMS]);
  const release = await hold(page, PENDING);
  const reading = page.waitForRequest(PENDING);
  await submit(page).click();
  await reading;
  // Todavía se ve el texto anterior.
  await acceptTerms(page).setChecked(true);
  release();
  await expect(page.getByRole('listitem')).toHaveText(NEWER_TERMS.summary.es);
  await expect(alertOf(page)).toBeVisible();
  await expect(acceptTerms(page)).not.toBeChecked();
  await expect(submit(page)).toBeDisabled();
});

test('HU-CUE-008 · Versión desactualizada y la vigente no carga', async ({ page }) => {
  await mockAcceptError(page, 409, 'legal_version_outdated');
  await openLegalUpdate(page);
  await acceptTerms(page).check();
  await mockApi(page, 500, {}, PENDING);
  await submit(page).click();
  // La versión que ya no vale no se queda a la vista.
  await expect(alertOf(page)).toHaveText(/^No pudimos cargar los cambios/);
  await expect(acceptTerms(page)).toHaveCount(0);
  await mockPending(page, [NEWER_TERMS]);
  await page.getByRole('button', { name: 'Intentar de nuevo' }).click();
  await expect(page.getByRole('listitem')).toHaveText(NEWER_TERMS.summary.es);
  await expect(acceptTerms(page)).not.toBeChecked();
});

test('HU-CUE-008 · Sin conexión', async ({ page, context }) => {
  await mockAccepted(page);
  await openLegalUpdate(page);
  await acceptTerms(page).check();
  await context.setOffline(true);
  await expect(page.getByText('Sin conexión', { exact: true })).toBeInViewport();
  await expect(submit(page)).toBeDisabled();
  await context.setOffline(false);
  // Lo marcado sigue marcado.
  await expect(acceptTerms(page)).toBeChecked();
  await submit(page).click();
  await expect(page).toHaveURL(DESIGN);
});

test('HU-CUE-008 · Error inesperado', async ({ page }) => {
  await mockAcceptError(page, 500, 'internal_error');
  const sent = watch(page, PATH);
  await openLegalUpdate(page);
  await acceptTerms(page).check();
  await submit(page).click();
  await expect(alertOf(page)).toHaveText(
    `No pudimos registrar tu aceptación. Intenta de nuevo. Código: ${REQUEST_ID}`,
  );
  await expect(alertOf(page)).toBeFocused();
  await expect(acceptTerms(page)).toBeChecked();

  await page.unroute(ACCEPTANCES);
  await page.route(ACCEPTANCES, (route) => route.abort('connectionreset'));
  await submit(page).click();
  await expect(alertOf(page)).toHaveText(
    'No pudimos registrar tu aceptación. Revisa tu conexión e intenta de nuevo.',
  );
  // Tal vez alguno sí llegó: el mismo envío repite la llave.
  await mockAccepted(page);
  await submit(page).click();
  await expect(page).toHaveURL(DESIGN);
  expect(new Set(sent.map(({ headers }) => headers['idempotency-key'])).size).toBe(1);
});

test('HU-CUE-008 · Demasiados intentos', async ({ page }) => {
  await mockAcceptError(page, 429, 'rate_limited', { retryAfter: 40 });
  await openLegalUpdate(page);
  await acceptTerms(page).check();
  await submit(page).click();
  await expect(alertOf(page)).toHaveText('Intenta de nuevo en 1 min');
});

test('HU-CUE-008 · Un doble toque es un solo envío', async ({ page }) => {
  await mockAccepted(page);
  const release = await hold(page, ACCEPTANCES);
  const sent = watch(page, PATH);
  await openLegalUpdate(page);
  await acceptTerms(page).check();
  await submit(page).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(submit(page)).toBeDisabled();
  release();
  await expect(page).toHaveURL(DESIGN);
  expect(sent).toHaveLength(1);
});

test('HU-CUE-008 · Dos documentos a la vez', async ({ page }) => {
  await mockAccepted(page, [TERMS, PRIVACY]);
  const sent = watch(page, PATH);
  // La base no promete el orden.
  await openLegalUpdate(page, [PRIVACY, TERMS]);
  await expect(question(page, 'Actualizamos nuestros documentos')).toBeFocused();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Términos y condiciones',
    'Política de privacidad',
  ]);
  // La línea separa un documento del otro, no del título.
  await expect(page.getByRole('region').first()).toHaveCSS('border-top-width', '0px');
  const privacy = page.getByRole('region', { name: 'Política de privacidad' });
  await expect(privacy).toHaveCSS('border-top-width', '1px');
  await expect(privacy.getByRole('heading', { level: 3, name: 'Qué cambió' })).toBeVisible();
  await expect(privacy.getByText('Vigente desde el 1 feb 2027', { exact: true })).toBeVisible();
  await expect(privacy.getByRole('listitem')).toHaveText(PRIVACY.summary.es);
  await expect(privacy.getByRole('link')).toHaveAttribute('href', '/privacy');

  await acceptTerms(page).check();
  await expect(submit(page)).toBeDisabled();
  await acceptPrivacy(page).check();
  await submit(page).click();
  await expect(page).toHaveURL(DESIGN);
  expect(sent.map(({ body }) => body)).toEqual([
    {
      documents: [
        { document: 'terms', version: '3.1.0' },
        { document: 'privacy', version: '3.1.0' },
      ],
    },
  ]);
});

test('HU-CUE-008 · Solo la Política de privacidad', async ({ page }) => {
  await openLegalUpdate(page, [PRIVACY]);
  await expect(question(page, 'Actualizamos nuestra Política de privacidad')).toBeVisible();
  await expect(acceptPrivacy(page)).not.toBeChecked();
});

test('HU-CUE-008 · Sin documentos pendientes sale sola', async ({ page }) => {
  await watchTexts(page);
  await openLegalUpdate(page, []);
  await expect(page).toHaveURL(DESIGN);
  expect(await seenTexts(page)).not.toContain('Qué cambió');
  // No queda en el historial.
  await page.goBack();
  await expect(page).not.toHaveURL(/legal-update/);
});

test('HU-CUE-008 · La lectura falla', async ({ page }) => {
  await mockApi(page, 500, {}, PENDING);
  await storeSession(page);
  await page.goto(LEGAL_UPDATE);
  await expect(alertOf(page)).toHaveText(
    'No pudimos cargar los cambios. Revisa tu conexión e intenta de nuevo.',
  );
  await expect(alertOf(page)).toBeFocused();
  await expect(later(page)).toBeEnabled();
  await mockPending(page, [TERMS]);
  await page.getByRole('button', { name: 'Intentar de nuevo' }).click();
  await expect(termsTitle(page)).toBeFocused();
  await expect(alertOf(page)).toHaveCount(0);
});

test('HU-CUE-008 · Mientras carga se puede salir', async ({ page }) => {
  const release = await hold(page, PENDING);
  await storeSession(page);
  await page.goto(LEGAL_UPDATE);
  await expect(submit(page)).toBeDisabled();
  await later(page).click();
  await expect(page).toHaveURL(DESIGN);
  release();
});
