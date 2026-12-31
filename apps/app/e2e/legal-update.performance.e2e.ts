import {
  acceptTerms,
  LEGAL_UPDATE,
  mockAcceptError,
  mockPending,
  PENDING,
  submit,
  TERMS,
  termsTitle,
} from './support/legal-update.ts';
import { expect, hold, storeSession, test } from './support/register.ts';
import { observeVitals, simulatePhone } from './support/vitals.ts';

test('HU-CUE-008 · Rendimiento', async ({ page }, testInfo) => {
  await mockPending(page, [TERMS]);
  await mockAcceptError(page, 500, 'internal_error');
  await storeSession(page);
  await simulatePhone(page);
  await page.addInitScript(observeVitals);
  // Los documentos llegan tarde, con el esqueleto ya a la vista.
  const release = await hold(page, PENDING);
  await page.goto(LEGAL_UPDATE);
  await expect(submit(page)).toBeVisible();
  await page.waitForTimeout(500);
  release();
  await expect(termsTitle(page)).toBeVisible();
  await page.waitForTimeout(500);

  for (let press = 0; press < 3; press += 1) await acceptTerms(page).click();
  await submit(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.waitForTimeout(500);

  const { cls, interactions } = await page.evaluate(() => window.vitals);
  const durations = Object.values(interactions);
  const inp = Math.max(...durations);
  const result = `INP ${String(inp)} ms (${String(durations.length)} interacciones) · CLS ${cls.toFixed(3)}`;
  testInfo.annotations.push({ type: 'medición', description: result });
  console.info(result);
  expect(durations.length).toBeGreaterThan(2);
  expect(inp).toBeLessThan(200);
  expect(cls).toBeLessThan(0.1);
});
