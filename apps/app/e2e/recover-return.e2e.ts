import { mockSignedIn, signIn } from './support/login.ts';
import { fillReset, mockChanged, mockSent, reachCode, saveButton } from './support/recover.ts';
import { expect, question, test } from './support/register.ts';

test.describe('HU-CUE-006 · Con una página pedida sin sesión', () => {
  const loginForProfile = `/login?returnTo=${encodeURIComponent('/profile')}`;

  test.beforeEach(async ({ page }) => {
    await mockSignedIn(page);
    await mockSent(page);
    await mockChanged(page);
    await page.goto('/profile');
    await expect(page).toHaveURL(loginForProfile);
    await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
    await expect(question(page, 'Recupera tu contraseña')).toBeVisible();
  });

  test('HU-CUE-006 · Tras cambiar la contraseña y entrar, llega a esa página', async ({ page }) => {
    await reachCode(page);
    await fillReset(page);
    await saveButton(page).click();
    await expect(question(page, 'Inicia sesión')).toBeVisible();
    await expect(page).toHaveURL(loginForProfile);
    await signIn(page);
    await expect(page).toHaveURL('/profile');
  });

  test('HU-CUE-006 · "Volver a iniciar sesión" la conserva', async ({ page }) => {
    await page.getByRole('link', { name: 'Volver a iniciar sesión' }).click();
    await expect(question(page, 'Inicia sesión')).toBeVisible();
    await expect(page).toHaveURL(loginForProfile);
    await signIn(page);
    await expect(page).toHaveURL('/profile');
  });
});

test('HU-CUE-006 · Otro sitio como página de origen se descarta', async ({ page }) => {
  await page.goto(`/recover?returnTo=${encodeURIComponent('//otro-sitio.com')}`);
  await expect(question(page, 'Recupera tu contraseña')).toBeVisible();
  await expect(page).toHaveURL('/recover');
  await expect(page.getByRole('link', { name: 'Volver a iniciar sesión' })).toHaveAttribute(
    'href',
    '/login',
  );
});
