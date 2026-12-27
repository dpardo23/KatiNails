import { chooseWithKeyboard, heading, selector } from './support/locale.ts';
import { expect, openRegister, storeSession, test } from './support/register.ts';
import { observeVitals, simulatePhone } from './support/vitals.ts';

// cspell:words você
// cspell:ignore networkidle

test('HU-GEN-007 · Rendimiento', async ({ page }, testInfo) => {
  await storeSession(page);
  await simulatePhone(page);
  await page.addInitScript(observeVitals);
  await openRegister(page);
  await page.waitForLoadState('networkidle');
  const files: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    // El guardado en la cuenta también sale, pero no es una descarga.
    if (pathname.startsWith('/assets/')) files.push(pathname);
  });

  // Con los textos por descargar y, a la vuelta, ya descargados: ahí se dibuja en la misma interacción.
  for (const [locale, key, title] of [
    ['en', 'ArrowDown', 'What’s your name?'],
    ['pt', 'ArrowDown', 'Como você se chama?'],
    ['en', 'ArrowUp', 'What’s your name?'],
    ['es', 'ArrowUp', '¿Cómo te llamas?'],
  ] as const) {
    const before = files.length;
    await chooseWithKeyboard(page, key);
    await expect(heading(page, title)).toBeVisible();
    await expect(selector(page)).toHaveValue(locale);
    await page.waitForTimeout(500);
    const downloaded = files.slice(before);
    const isFirst = key === 'ArrowDown';
    expect(downloaded).toEqual(
      isFirst ? [expect.stringMatching(new RegExp(`/assets/${locale}-[^/]+\\.js$`))] : [],
    );
  }

  const { interactions } = await page.evaluate(() => window.vitals);
  const durations = Object.values(interactions);
  const inp = Math.max(...durations);
  const result = `INP del cambio de idioma ${String(inp)} ms (${String(durations.length)} interacciones)`;
  testInfo.annotations.push({ type: 'medición', description: result });
  console.info(result);
  expect(durations.length).toBeGreaterThan(3);
  expect(inp).toBeLessThanOrEqual(100);
});
