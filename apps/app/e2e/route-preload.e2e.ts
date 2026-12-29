import type { Page } from '@playwright/test';
import { expect, test } from './support/register.ts';

const scriptsIn = (text: string): string[] => text.match(/\/assets\/[^">]+\.js/g) ?? [];

/** Piezas pedidas hasta que la pantalla se ve, una entrada por pedido. */
async function openAndWatch(page: Page, path: string) {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(...scriptsIn(request.url())));
  const response = await page.goto(path);
  await expect(page.locator('h1')).toBeVisible();
  return { asked, response };
}

for (const path of ['/login', '/login/', '/register', '/recover']) {
  test(`RNF-REN-001 · "${path}" adelanta justo las piezas que usa`, async ({ page, request }) => {
    const served = await request.get(path);
    const preloaded = scriptsIn(served.headers()['link'] ?? '');
    const inHtml = scriptsIn(await served.text());
    // Sin el encabezado, solo se pide lo que la pantalla usa de verdad.
    await page.route(
      (url) => url.pathname === path,
      async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, headers: { ...response.headers(), link: '' } });
      },
    );
    const { asked } = await openAndWatch(page, path);
    const used = [...new Set(asked)].filter((file) => !inHtml.includes(file));
    expect(used.length).toBeGreaterThan(0);
    expect(preloaded.toSorted()).toEqual(used.toSorted());
  });
}

test('RNF-REN-001 · Una pieza adelantada no se baja dos veces', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Solo está comprobado en Chromium.');
  const { asked, response } = await openAndWatch(page, '/login');
  expect(asked).toEqual(expect.arrayContaining(scriptsIn(response?.headers()['link'] ?? '')));
  expect(asked).toHaveLength(new Set(asked).size);
});
