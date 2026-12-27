import {
  expect,
  field,
  fillForm,
  nextButton,
  question,
  test,
  TURNSTILE,
} from './support/register.ts';
import { observeVitals, simulatePhone } from './support/vitals.ts';

test('HU-CUE-001 · Rendimiento', async ({ page }, testInfo) => {
  await simulatePhone(page);
  await page.addInitScript(observeVitals);
  // Turnstile llega tarde, cuando el formulario ya está a la vista.
  await page.route(TURNSTILE, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fallback();
  });
  await page.goto('/register');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeAttached();
  const { lcp } = await page.evaluate(() => window.vitals);

  await field(page, 'Nombres').click();
  await page.keyboard.type('Ana2', { delay: 60 });
  await nextButton(page).click();
  await expect(page.locator('#firstNames-error')).toContainText('Quita el 2');
  await fillForm(page);
  await page.getByRole('button', { name: 'Atrás' }).click();
  await expect(question(page, 'Crea tu contraseña')).toBeVisible();
  await field(page, 'Contraseña').click();
  await page.keyboard.type(' y rojo', { delay: 60 });
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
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
