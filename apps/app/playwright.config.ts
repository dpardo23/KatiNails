import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const isCi = process.env['CI'] !== undefined;
const baseURL = `http://127.0.0.1:${String(PORT)}`;
const phone = { viewport: { width: 375, height: 667 }, locale: 'es-BO' };

// Prueba la app compilada (dist/) con los encabezados de producción. Antes hay que correr `build`.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL,
    // Las solicitudes de un service worker no pasan por las simulaciones.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `node e2e/serve.mjs ${String(PORT)}`,
    url: baseURL,
    reuseExistingServer: false,
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: '**/*.performance.e2e.ts',
      use: { ...devices['Pixel 7'], ...phone },
    },
    {
      name: 'webkit',
      testIgnore: '**/*.performance.e2e.ts',
      use: { ...devices['iPhone SE (3rd gen)'], ...phone },
    },
    {
      // Al final y sin otras pruebas en paralelo: mide tiempos. Solo Chromium los simula.
      name: 'rendimiento',
      testMatch: '**/*.performance.e2e.ts',
      dependencies: ['chromium', 'webkit'],
      workers: 1,
      use: { ...devices['Pixel 7'], ...phone },
    },
  ],
});
