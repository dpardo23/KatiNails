import { expect, mockApiError, REQUEST_ID, test, watchRegistrations } from './support/register.ts';

// cspell:words conta Nomes

test.use({ locale: 'en-US' });

test('HU-CUE-001 · Idiomas', async ({ page }) => {
  const sent = watchRegistrations(page);
  const field = (label: string) => page.getByLabel(label, { exact: true });
  const heading = (name: string) => page.getByRole('heading', { level: 1, name });
  const lang = page.locator('html');

  await page.goto('/register');
  await expect(heading('Create your account')).toBeVisible();
  await expect(lang).toHaveAttribute('lang', 'en');

  // Errores de validación en inglés.
  await page.getByRole('checkbox', { name: /I accept the/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('region', { name: 'Check these details' })).toBeVisible();
  await expect(page.locator('#firstNames-error')).toHaveText('Enter your first names');

  await field('First names').fill('Ana María');
  await field('Paternal last name').fill('Pérez');
  await field('Mobile number').fill('71234567');
  await field('Email').fill('ana@correo.com');
  await field('Password').fill('luna verde de enero');
  await field('Repeat the password').fill('luna verde de enero');
  await page.getByRole('radio', { name: 'I am over 18 years old' }).check();

  // Errores de la API en inglés.
  await mockApiError(page, 500, 'internal_error');
  await expect(page.getByText('Security check ready')).toBeVisible();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toContainText(
    `We couldn’t create your account. Try again. Code: ${REQUEST_ID}`,
  );
  expect(sent.at(-1)?.body['locale']).toBe('en');

  // Cambiar de idioma no borra lo escrito.
  const selector = page.getByRole('combobox', { name: 'Language' });
  await expect(selector.locator('option')).toHaveText(['Español', 'English', 'Português']);
  await selector.selectOption('pt');
  await expect(heading('Crie sua conta')).toBeVisible();
  await expect(lang).toHaveAttribute('lang', 'pt');
  await expect(field('Nomes')).toHaveValue('Ana María');
  await expect(field('E-mail')).toHaveValue('ana@correo.com');

  // La elección manda sobre el idioma del navegador al volver a abrir.
  await page.reload();
  await expect(heading('Crie sua conta')).toBeVisible();
  await page.getByRole('combobox', { name: 'Idioma' }).selectOption('es');
  await expect(heading('Crea tu cuenta')).toBeVisible();
});
