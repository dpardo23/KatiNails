import type { Page } from '@playwright/test';
import {
  expect,
  field,
  fillForm,
  nextButton,
  question,
  test,
  TURNSTILE,
} from './support/register.ts';

/** El 4G lento de Lighthouse para teléfonos: 1,6 Mbps, 150 ms de ida y vuelta y CPU 4 veces más lenta. */
async function simulatePhone(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
}

interface Vitals {
  lcp: number;
  cls: number;
  interactions: Record<string, number>;
}
declare global {
  interface Window {
    vitals: Vitals;
  }
}

/** Mide desde antes de cargar, con las mismas reglas de Core Web Vitals. */
function observeVitals() {
  const vitals: Vitals = { lcp: 0, cls: 0, interactions: {} };
  window.vitals = vitals;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) vitals.lcp = entry.startTime;
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
    })[]) {
      // La suma de todos los saltos nunca es menor que la peor ventana: es más estricto.
      if (!entry.hadRecentInput) vitals.cls += entry.value;
    }
  }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as PerformanceEventTiming[]) {
      const id = String(entry.interactionId);
      if (id === '0') continue;
      vitals.interactions[id] = Math.max(vitals.interactions[id] ?? 0, entry.duration);
    }
  }).observe({ type: 'event', durationThreshold: 16, buffered: true } as PerformanceObserverInit);
}

test('HU-CUE-001 · Rendimiento', async ({ page }, testInfo) => {
  await simulatePhone(page);
  await page.addInitScript(observeVitals);
  // Turnstile llega tarde, cuando el formulario ya está a la vista.
  await page.route(TURNSTILE, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fallback();
  });
  await page.goto('/register');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const formTop = () =>
    nextButton(page).evaluate((button) => button.getBoundingClientRect().top + window.scrollY);
  const before = await formTop();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeAttached();
  expect(await formTop()).toBe(before);
  const { lcp } = await page.evaluate(() => window.vitals);

  await field(page, 'Nombres').click();
  await page.keyboard.type('Ana2', { delay: 60 });
  await nextButton(page).click();
  await expect(page.locator('#firstNames-error')).toContainText('Quita el 2');
  await fillForm(page);
  await page.getByRole('button', { name: 'Atrás' }).click();
  await expect(question(page, 'Crea tu contraseña')).toBeVisible();
  await field(page, 'Contraseña').click();
  await page.keyboard.type(' y rojo', { delay: 60 });
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await page.waitForTimeout(500);

  const { cls, interactions } = await page.evaluate(() => window.vitals);
  const durations = Object.values(interactions);
  const inp = Math.max(...durations);
  const result = `LCP ${lcp.toFixed(0)} ms · INP ${String(inp)} ms (${String(durations.length)} interacciones) · CLS ${cls.toFixed(3)}`;
  testInfo.annotations.push({ type: 'medición', description: result });
  console.info(result);

  expect(durations.length).toBeGreaterThan(5);
  expect(lcp).toBeGreaterThan(0);
  expect(lcp).toBeLessThan(2000);
  expect(inp).toBeLessThan(200);
  expect(cls).toBeLessThan(0.1);
});
