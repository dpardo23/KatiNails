import {
  adult,
  alertOf,
  mockOnboardingError,
  ONBOARDING,
  openOnboarding,
  startButton,
  welcome,
} from './support/google-onboarding.ts';
import { acceptLegal, expect, field, test } from './support/register.ts';
import { observeVitals, simulatePhone } from './support/vitals.ts';

test('HU-CUE-020 · Rendimiento', async ({ page }, testInfo) => {
  await openOnboarding(page, { isRestarted: true });
  await mockOnboardingError(page, 500, 'internal_error');
  await simulatePhone(page);
  await page.addInitScript(observeVitals);
  // Vuelve a abrir la app sin haber terminado.
  await page.goto(ONBOARDING);
  await expect(welcome(page)).toBeVisible();
  await page.waitForTimeout(500);
  const { lcp } = await page.evaluate(() => window.vitals);

  await field(page, 'Celular').click();
  await page.keyboard.type('7123', { delay: 60 });
  await field(page, 'Nombres').click();
  await expect(page.locator('#phoneNumber-error')).not.toBeEmpty();
  await field(page, 'Celular').click();
  await page.keyboard.press('End');
  await page.keyboard.type('4567', { delay: 60 });
  await adult(page).click();
  await acceptLegal(page).click();
  await startButton(page).click();
  await expect(alertOf(page)).toBeVisible();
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
