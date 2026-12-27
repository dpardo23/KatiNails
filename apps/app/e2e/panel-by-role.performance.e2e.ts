// cspell:ignore networkidle
import { expect, storeSession, test } from './support/register.ts';
import { observeVitals, simulatePhone } from './support/vitals.ts';

for (const [path, claims] of [
  ['/', { user_role: 'client', aal: 'aal1' }],
  ['/staff/today', { user_role: 'employee', aal: 'aal2' }],
  ['/admin/today', { user_role: 'admin', aal: 'aal2' }],
] as const) {
  test(`HU-GEN-002 · Rendimiento de ${path}`, async ({ page }, testInfo) => {
    await storeSession(page, claims);
    await simulatePhone(page);
    await page.addInitScript(observeVitals);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // Lo que llega tarde, como el aviso del correo, también cuenta.
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);

    const { lcp, cls } = await page.evaluate(() => window.vitals);
    const result = `${path}: LCP ${lcp.toFixed(0)} ms · CLS ${cls.toFixed(3)}`;
    testInfo.annotations.push({ type: 'medición', description: result });
    console.info(result);
    expect(lcp).toBeGreaterThan(0);
    expect(lcp).toBeLessThan(2000);
    expect(cls).toBeLessThan(0.1);
  });
}
