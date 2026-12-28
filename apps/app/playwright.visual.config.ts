import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.ts';

// Compara cada pantalla con su imagen de e2e/capturas. Se corre con scripts/capturas.sh: las letras y
// el dibujo cambian de una computadora a otra, y la imagen oficial de Playwright es igual en todas.
export default defineConfig({
  ...base,
  testMatch: '**/*.visual.ts',
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'informe-capturas' }]],
  // Una diferencia es una diferencia: repetir la prueba solo la escondería.
  retries: 0,
  snapshotPathTemplate: '{testDir}/capturas/{arg}{ext}',
  // Sin imagen de referencia, la prueba falla en lugar de crearla. Se crean con --update-snapshots.
  updateSnapshots: 'none',
  projects: [
    {
      name: 'capturas',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 375, height: 667 },
        deviceScaleFactor: 1,
        locale: 'es-BO',
        timezoneId: 'America/La_Paz',
        contextOptions: { reducedMotion: 'reduce' },
      },
    },
  ],
});
