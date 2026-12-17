// Spike T-04, prueba 24: islas hidratadas sin errores de CSP en Chromium y WebKit.
import { expect, test } from '@playwright/test';

test('islas hidratadas sin violaciones de CSP', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (/content security policy|csp|refused/i.test(m.text())) problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      const w = window as unknown as { cspViolations?: string[] };
      w.cspViolations ??= [];
      w.cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });

  await page.goto('/spike/csp/');
  const csp = await page
    .locator('meta[http-equiv="content-security-policy"]')
    .getAttribute('content');
  expect(csp).toContain('script-src');

  const counters = page.getByTestId('counter');
  await counters.nth(0).click();
  await expect(counters.nth(0)).toHaveText('clics: 1');
  await counters.nth(1).scrollIntoViewIfNeeded();
  await counters.nth(1).click();
  await counters.nth(1).click();
  await expect(counters.nth(1)).toHaveText('clics: 2');
  await expect(page.locator('#inline')).toHaveText('script de Astro ejecutado');

  const violations = await page.evaluate(
    () => (window as unknown as { cspViolations?: string[] }).cspViolations ?? [],
  );
  expect([...problems, ...violations]).toEqual([]);
});
