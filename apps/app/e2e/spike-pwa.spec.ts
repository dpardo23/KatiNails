// Spike T-04, prueba 28: la PWA se puede instalar y abre sin conexión.
import { expect, test } from '@playwright/test';

test('PWA instalable y sin conexión', async ({ page, context, browserName }) => {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(String(e)));

  await page.goto('/');
  await expect(page.locator('#root')).not.toBeEmpty();
  const swReady = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg.active);
  });
  expect(swReady).toBe(true);

  if (browserName === 'chromium') {
    const cdp = await context.newCDPSession(page);
    const { installabilityErrors } = (await cdp.send('Page.getInstallabilityErrors')) as {
      installabilityErrors: { errorId: string }[];
    };
    expect(installabilityErrors.map((e) => e.errorId)).toEqual([]);
  }

  await page.reload(); // la página queda controlada por el service worker
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#root')).not.toBeEmpty();
  await page.goto('/una/ruta/cualquiera');
  await expect(page.locator('#root')).not.toBeEmpty();
  await context.setOffline(false);
  expect(problems).toEqual([]);
});
