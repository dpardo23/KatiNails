import { expect, hold, question, test } from './support/register.ts';
import { AUTH_LOGOUT, loggedOut, logoutButton, mockLogout } from './support/session.ts';
import { notice, openSignedIn } from './support/verify-email.ts';
import { observeVitals, simulatePhone } from './support/vitals.ts';

test('HU-CUE-004 · Rendimiento', async ({ page }, testInfo) => {
  await mockLogout(page);
  // El servidor no responde: la pantalla cambia igual.
  const release = await hold(page, AUTH_LOGOUT);
  await simulatePhone(page);
  await page.addInitScript(observeVitals);
  await openSignedIn(page, '/profile');
  await expect(notice(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await logoutButton(page).click();
  await expect(question(page, 'Inicia sesión')).toBeVisible();
  await expect(loggedOut(page)).toBeVisible();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  await page.waitForTimeout(500);

  const { cls, interactions } = await page.evaluate(() => window.vitals);
  release();
  const inp = Math.max(...Object.values(interactions));
  const result = `INP ${String(inp)} ms · CLS ${cls.toFixed(3)}`;
  testInfo.annotations.push({ type: 'medición', description: result });
  console.info(result);
  expect(inp).toBeGreaterThan(0);
  expect(inp).toBeLessThan(200);
  expect(cls).toBeLessThan(0.1);
});
