import {
  acceptTerms,
  DESIGN,
  later,
  LEGAL_UPDATE,
  mockAccepted,
  mockAcceptError,
  mockPending,
  openLegalUpdate,
  submit,
  TERMS,
} from './support/legal-update.ts';
import { mockSignedIn } from './support/login.ts';
import { expect, PASSWORD, storeSession, test } from './support/register.ts';
import { expiredDialog, mockRenewalRejected, signInFromDialog } from './support/session.ts';
import { notice as emailNotice, watch } from './support/verify-email.ts';

for (const returnTo of ['//otro-sitio.com', 'https://otro-sitio.com', '/legal-update']) {
  test(`HU-CUE-008 · Un regreso a ${returnTo} lleva al inicio`, async ({ page }) => {
    await openLegalUpdate(page, [TERMS], `/legal-update?returnTo=${encodeURIComponent(returnTo)}`);
    await later(page).click();
    await expect(page).toHaveURL('/');
  });
}

test('HU-CUE-008 · La sesión vence al aceptar', async ({ page }) => {
  await mockRenewalRejected(page);
  await mockSignedIn(page);
  await mockAcceptError(page, 401, 'session_expired');
  const sent = watch(page, '/legal-acceptances');
  await openLegalUpdate(page);
  await acceptTerms(page).check();
  await submit(page).click();
  await expect(expiredDialog(page)).toBeVisible();
  await expect(expiredDialog(page).getByText('Comprobación de seguridad lista')).toBeVisible();
  await mockAccepted(page);
  await expiredDialog(page).getByLabel('Correo', { exact: true }).fill('ana@correo.com');
  await signInFromDialog(page, PASSWORD);
  await expect(page).toHaveURL(DESIGN);
  expect(new Set(sent.map(({ headers }) => headers['idempotency-key'])).size).toBe(1);
});

test('HU-CUE-008 · La sesión vence y no quiere entrar', async ({ page }) => {
  await mockRenewalRejected(page);
  await mockAcceptError(page, 401, 'session_expired');
  await openLegalUpdate(page);
  await acceptTerms(page).check();
  await submit(page).click();
  await expiredDialog(page).getByRole('button', { name: 'Más tarde' }).click();
  await expect(page).toHaveURL(`/login?returnTo=${encodeURIComponent(DESIGN)}`);
});

test('HU-CUE-008 · Sin sesión pide entrar y vuelve a donde estaba', async ({ page }) => {
  await page.goto(LEGAL_UPDATE);
  await expect(page).toHaveURL(`/login?returnTo=${encodeURIComponent(DESIGN)}`);
});

test('HU-CUE-008 · Al personal no se le muestra', async ({ page }) => {
  await storeSession(page, { user_role: 'employee', aal: 'aal2' });
  await page.goto(LEGAL_UPDATE);
  await expect(page).toHaveURL('/staff/today');
});

test('HU-CUE-008 · El aviso del correo no tapa el botón', async ({ page }) => {
  await mockPending(page, [TERMS]);
  await storeSession(page);
  await page.goto('/');
  await expect(emailNotice(page)).toBeVisible();
  await page.goto(LEGAL_UPDATE);
  await expect(page.getByRole('link', { name: 'Leer el documento completo' })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(emailNotice(page)).toHaveCount(0);
});
