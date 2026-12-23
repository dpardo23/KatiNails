import { expect, mockApiError, REQUEST_ID, test, watchRegistrations } from './support/register.ts';

// cspell:words conta Nomes senha você Voltar

test.use({ locale: 'en-US' });

test('HU-CUE-001 · Idiomas', async ({ page }) => {
  const sent = watchRegistrations(page);
  const field = (label: string) => page.getByLabel(label, { exact: true });
  const heading = (name: string) => page.getByRole('heading', { level: 1, name });
  const lang = page.locator('html');

  await page.goto('/register');
  await expect(heading('What’s your name?')).toBeVisible();
  const next = page.getByRole('button', { name: 'Continue' });
  await expect(lang).toHaveAttribute('lang', 'en');

  // Errores de validación en inglés.
  await next.click();
  await expect(page.locator('#firstNames-error')).toHaveText('Enter your first names');

  await field('First names').fill('Ana María');
  await field('Last names').fill('Pérez Rojas');
  await next.click();
  await field('Email').fill('ana@correo.com');
  await next.click();
  await field('Password').fill('luna verde de enero');
  await next.click();
  await page.getByRole('radio', { name: 'I am 18 or older' }).check();
  await page.getByRole('checkbox', { name: /I accept the/ }).check();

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
  await expect(heading('Crie sua senha')).toBeVisible();
  await expect(lang).toHaveAttribute('lang', 'pt');
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(field('Email')).toHaveValue('ana@correo.com');

  // La elección manda sobre el idioma del navegador al volver a abrir.
  await page.reload();
  await expect(heading('Como você se chama?')).toBeVisible();
  await page.getByRole('combobox', { name: 'Idioma' }).selectOption('es');
  await expect(heading('¿Cómo te llamas?')).toBeVisible();
});
