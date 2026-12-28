import { keepSession, loginButton, mockSignInError, signIn } from './support/login.ts';
import { expect, field, hold, test, TURNSTILE } from './support/register.ts';
import { observeVitals, simulatePhone } from './support/vitals.ts';

test('HU-CUE-003 · Rendimiento', async ({ page }, testInfo) => {
  await simulatePhone(page);
  await page.addInitScript(observeVitals);
  await mockSignInError(page, 401, 'invalid_credentials');
  // Turnstile llega tarde, cuando el formulario ya está a la vista.
  const release = await hold(page, TURNSTILE);
  await page.goto('/login');
  await expect(page.getByText('Haciendo una comprobación de seguridad…')).toBeVisible();
  // Con las letras de la marca ya puestas.
  await page.evaluate(() => document.fonts.ready);
  const place = await loginButton(page).boundingBox();
  release();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  expect(await loginButton(page).boundingBox()).toEqual(place);
  const { lcp } = await page.evaluate(() => window.vitals);

  await loginButton(page).click();
  await expect(page.locator('#password-error')).not.toBeEmpty();
  await field(page, 'Correo').click();
  await page.keyboard.type('ana@correo.com', { delay: 60 });
  await field(page, 'Contraseña').click();
  await page.keyboard.type('luna verde', { delay: 60 });
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await keepSession(page).click();
  await signIn(page);
  await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos');
  await page.waitForTimeout(500);

  const { cls, interactions } = await page.evaluate(() => window.vitals);
  const durations = Object.values(interactions);
  const inp = Math.max(...durations);
  const result = `LCP ${lcp.toFixed(0)} ms · INP ${String(inp)} ms (${String(durations.length)} interacciones) · CLS ${cls.toFixed(3)}`;
  testInfo.annotations.push({ type: 'medición', description: result });
  console.info(result);

  expect(durations.length).toBeGreaterThan(5);
  expect(lcp).toBeGreaterThan(0);
  expect(lcp).toBeLessThan(2000);
  expect(inp).toBeLessThan(200);
  expect(cls).toBeLessThan(0.1);
});
