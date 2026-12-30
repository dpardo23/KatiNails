import { expect, test } from './support/register.ts';

test('RNF-UI-002 · El logo de la cabecera se ve y no se deforma', async ({ page }) => {
  await page.goto('/login');
  const logo = page.getByRole('link', { name: 'Katinails, ir al inicio' }).locator('img');
  await expect(logo).toBeVisible();
  const { drawn, real } = await logo.evaluate((image: HTMLImageElement) => ({
    drawn: image.clientWidth / image.clientHeight,
    real: image.naturalWidth / image.naturalHeight,
  }));
  expect(real).toBeGreaterThan(5);
  expect(Math.abs(drawn - real)).toBeLessThan(0.2);
});

test('RNF-WEB-001 · Los íconos de la pestaña y de la app instalada existen', async ({ page }) => {
  await page.goto('/login');
  const { icons } = (await (await page.request.get('/manifest.webmanifest')).json()) as {
    icons: { src: string; sizes: string; purpose?: string }[];
  };
  expect(icons.map(({ sizes, purpose = 'any' }) => `${sizes} ${purpose}`)).toEqual([
    '192x192 any',
    '512x512 any',
    '512x512 maskable',
  ]);
  const links = await page
    .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
    .evaluateAll((all) => all.map((link) => link.getAttribute('href') ?? ''));
  expect(links).toHaveLength(3);
  // Si falta el archivo, el servidor responde con la página de la app.
  for (const src of [...links, ...icons.map((icon) => icon.src)]) {
    const response = await page.request.get(src);
    expect(response.headers()['content-type'], src).toMatch(/^image\//);
  }
});
