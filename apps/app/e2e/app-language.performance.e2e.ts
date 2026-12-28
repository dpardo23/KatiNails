import type { Page } from '@playwright/test';
import { chooseWithKeyboard, heading, selector, storedLocale } from './support/locale.ts';
import { expect, openRegister, storeSession, test } from './support/register.ts';
import { observeVitals, simulatePhone } from './support/vitals.ts';

// cspell:words você
// cspell:ignore networkidle

/** Cada cambio son tres teclas: abrir, mover y confirmar. */
const KEYS_PER_CHANGE = 3;

/** Una visita nueva, con los textos sin descargar. Devuelve lo que duró cada interacción. */
async function visit(page: Page): Promise<number[]> {
  // Las rutas simuladas apagan la caché del navegador: al abrir, todo se descarga otra vez.
  await openRegister(page);
  await page.waitForLoadState('networkidle');
  const files: string[] = [];
  const watch = (request: { url: () => string }) => {
    const { pathname } = new URL(request.url());
    // El guardado en la cuenta también sale, pero no es una descarga.
    if (pathname.startsWith('/assets/')) files.push(pathname);
  };
  page.on('request', watch);

  // Con los textos por descargar y, a la vuelta, ya descargados: ahí se dibuja en la misma interacción.
  let changes = 0;
  for (const [locale, key, title] of [
    ['en', 'ArrowDown', 'What’s your name?'],
    ['pt', 'ArrowDown', 'Como você se chama?'],
    ['en', 'ArrowUp', 'What’s your name?'],
    ['es', 'ArrowUp', '¿Cómo te llamas?'],
  ] as const) {
    const before = files.length;
    await chooseWithKeyboard(page, key);
    changes += 1;
    await expect(heading(page, title)).toBeVisible();
    await expect(selector(page)).toHaveValue(locale);
    // El navegador cuenta una tecla cuando ya dibujó su resultado, así que ya está medida.
    await page.waitForFunction(
      (keys) => performance.eventCounts.get('keyup') === keys,
      changes * KEYS_PER_CHANGE,
    );
    // Ya se guardó en la cuenta: lo que hiciera falta para eso también se habría descargado.
    await expect
      .poll(async () => (await storedLocale(page)).account)
      .toEqual({ accountId: 'u1', locale });
    const downloaded = files.slice(before);
    const isFirst = key === 'ArrowDown';
    expect(downloaded).toEqual(
      isFirst ? [expect.stringMatching(new RegExp(`/assets/${locale}-[^/]+\\.js$`))] : [],
    );
  }
  page.off('request', watch);
  const { interactions } = await page.evaluate(() => window.vitals);
  return Object.values(interactions);
}

test('HU-GEN-007 · Rendimiento', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await storeSession(page);
  await simulatePhone(page);
  await page.addInitScript(observeVitals);
  // La mediana de tres visitas: un pico aislado es del equipo que mide, no de la app.
  const worst: number[] = [];
  for (let count = 0; count < 3; count += 1) {
    const durations = await visit(page);
    expect(durations.length).toBeGreaterThan(3);
    worst.push(Math.max(...durations));
  }
  const inp = worst.toSorted((a, b) => a - b)[1];
  const result = `INP del cambio de idioma ${String(inp)} ms, mediana de ${worst.join(', ')} ms`;
  testInfo.annotations.push({ type: 'medición', description: result });
  console.info(result);
  expect(inp).toBeLessThanOrEqual(100);
});
