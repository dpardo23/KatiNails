import { expect, question, test } from './support/register.ts';
import { loggedOut, logoutButton, mockLogout } from './support/session.ts';
import { openSignedIn } from './support/verify-email.ts';

// Con el service worker de verdad: es el que podría guardar algo privado.
test.use({ serviceWorkers: 'allow' });

test('HU-CUE-004 · Sin datos privados en la caché tras salir', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Playwright solo maneja el service worker en Chromium.');
  await mockLogout(page);
  await openSignedIn(page, '/profile');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Ya con el service worker al mando: lo que pide la app pasa por él.
  await page.reload();
  await expect(question(page, 'Perfil')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Escribir el código' })).toBeVisible();
  await logoutButton(page).click();
  await expect(loggedOut(page)).toBeVisible();

  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return requests.flat().map(({ url }) => url);
  });
  // Queda la estructura de la app, y nada más.
  const { origin } = new URL(page.url());
  const isShell = (url: string) =>
    new URL(url).origin === origin &&
    /\.(js|css|html|woff2|svg|webmanifest)$|^\/icon-[a-z0-9-]+\.png$/.test(new URL(url).pathname);
  expect(cached.some((url) => new URL(url).pathname === '/index.html')).toBe(true);
  expect(cached.filter((url) => !isShell(url))).toEqual([]);

  await context.setOffline(true);
  await page.goto('/profile');
  await expect(question(page, 'Inicia sesión')).toBeVisible();
  await expect(question(page, 'Perfil')).toHaveCount(0);
  await expect(page.getByText('ana@correo.com')).toHaveCount(0);
});
