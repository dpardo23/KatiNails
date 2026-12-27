import type { Page } from '@playwright/test';

/** El 4G lento de Lighthouse para teléfonos: 1,6 Mbps, 150 ms de ida y vuelta y CPU 4 veces más lenta. */
export async function simulatePhone(page: Page) {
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
export function observeVitals() {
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
