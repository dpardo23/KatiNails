import { expectGoogleReady, GOOGLE_SCRIPT, googleSlot } from './support/google.ts';
import { expect, hold, test } from './support/register.ts';
import { observeVitals, simulatePhone } from './support/vitals.ts';

for (const [path, link] of [
  ['/login', 'Crea una'],
  ['/register', 'Inicia sesión'],
] as const) {
  test(`HU-CUE-005 · Rendimiento: ${path}`, async ({ page }, testInfo) => {
    await simulatePhone(page);
    await page.addInitScript(observeVitals);
    // Google llega tarde, cuando la pantalla ya está a la vista.
    const release = await hold(page, GOOGLE_SCRIPT);
    await page.goto(path);
    await expect(googleSlot(page)).toBeVisible();
    await expect(page.getByText('Comprobación de seguridad lista')).toBeAttached();
    await page.evaluate(() => document.fonts.ready);
    const below = page.getByRole('link', { name: link });
    const place = await below.boundingBox();
    release();
    await expectGoogleReady(page);
    await page.waitForTimeout(500);
    expect(await below.boundingBox()).toEqual(place);
    const { lcp, cls } = await page.evaluate(() => window.vitals);
    const result = `LCP ${lcp.toFixed(0)} ms · CLS ${cls.toFixed(3)}`;
    testInfo.annotations.push({ type: 'medición', description: result });
    console.info(result);
    expect(lcp).toBeGreaterThan(0);
    expect(lcp).toBeLessThan(2000);
    expect(cls).toBeLessThan(0.1);
  });
}
