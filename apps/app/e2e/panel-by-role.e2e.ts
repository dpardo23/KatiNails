import type { Page } from '@playwright/test';
import { expectNoAxeProblems, shortTargets } from './support/layout.ts';
import { expect, openRegister, storeSession, test } from './support/register.ts';

const CLIENT = { user_role: 'client', aal: 'aal1' };
const EMPLOYEE = { user_role: 'employee', aal: 'aal2' };
const ADMIN = { user_role: 'admin', aal: 'aal2' };

const DESTINATIONS = [
  { path: '/', claims: CLIENT, title: 'Katinails', tab: 'Katinails' },
  { path: '/staff/today', claims: EMPLOYEE, title: 'Hoy', tab: 'Hoy en Katinails' },
  { path: '/admin/today', claims: ADMIN, title: 'Hoy', tab: 'Hoy en Katinails' },
];

declare global {
  interface Window {
    seenTexts: string[];
  }
}

const heading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true });

/** Anota todo lo que se dibuja fuera de la cabecera, aunque dure un instante. */
async function watchTexts(page: Page) {
  await page.addInitScript(() => {
    window.seenTexts = [];
    new MutationObserver((mutations) => {
      for (const { addedNodes } of mutations) {
        for (const node of addedNodes) {
          const within = node instanceof Element ? node : node.parentElement;
          if (within?.closest('#root')) window.seenTexts.push(node.textContent ?? '');
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
}

/** Terminó en "/" sin haber visto el panel ni un mensaje. Devuelve lo que se ve. */
async function expectHome(page: Page) {
  await expect(page).toHaveURL('/');
  await expect(heading(page, 'Katinails')).toBeFocused();
  // Un bucle o un destello tardío todavía se notarían.
  await page.waitForTimeout(300);
  await expect(page).toHaveURL('/');
  const seen = (await page.evaluate(() => window.seenTexts)).join('\n');
  expect(seen).toContain('Katinails');
  expect(seen).not.toMatch(/Hoy|Not Found/);
  await expect(page.getByRole('alert')).toHaveCount(0);
}

test('HU-GEN-002 · Clienta en una ruta de otro rol o que no existe: vuelve igual a su inicio', async ({
  page,
}) => {
  await watchTexts(page);
  await storeSession(page, CLIENT);
  const results = [];
  for (const path of [
    '/admin/today',
    '/admin/no-existe',
    '/admin/settings',
    '/admin',
    '/staff',
    '/staff/agenda',
  ]) {
    await page.goto(path);
    await expectHome(page);
    await expect(page.getByRole('complementary')).toBeVisible();
    results.push({ title: await page.title(), text: await page.locator('body').innerText() });
  }
  for (const result of results) expect(result).toEqual(results[0]);
});

for (const [name, claims, path, destination] of [
  ['Empleada en una ruta de la admin', EMPLOYEE, '/admin/settings', '/staff/today'],
  ['Admin en una ruta de la empleada', ADMIN, '/staff/today', '/admin/today'],
  ['La empleada abre su panel', EMPLOYEE, '/staff/today', '/staff/today'],
  ['La admin abre su panel', ADMIN, '/admin/today', '/admin/today'],
  ['La empleada abre /staff', EMPLOYEE, '/staff', '/staff/today'],
  ['La admin abre /admin', ADMIN, '/admin', '/admin/today'],
] as const) {
  test(`HU-GEN-002 · ${name}`, async ({ page }) => {
    await watchTexts(page);
    await storeSession(page, claims);
    await page.goto(path);
    await expect(page).toHaveURL(destination);
    await expect(heading(page, 'Hoy')).toBeFocused();
    // Lo que otras pruebas exigen no haber visto, aquí sí se anota.
    expect((await page.evaluate(() => window.seenTexts)).join()).toContain('Hoy');
  });
}

for (const [name, claims, path] of [
  ['empleada', EMPLOYEE, '/staff/today'],
  ['admin', ADMIN, '/admin/today'],
] as const) {
  test(`HU-GEN-002 · El personal no llega al panel sin segundo factor: ${name}`, async ({
    page,
  }) => {
    await watchTexts(page);
    await storeSession(page, { ...claims, aal: 'aal1' });
    await page.goto(path);
    await expectHome(page);
  });
}

test('HU-GEN-002 · Sin sesión en una ruta de la admin', async ({ page }) => {
  await watchTexts(page);
  await page.goto('/admin/today');
  await expectHome(page);
});

test('HU-GEN-002 · Sin historial confuso: "Atrás" no vuelve a la ruta de otro rol', async ({
  page,
}) => {
  await storeSession(page, CLIENT);
  await openRegister(page);
  await page.goto('/admin/today');
  await expect(page).toHaveURL('/');
  await expect(heading(page, 'Katinails')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/register');
});

for (const { path, claims, title, tab } of DESTINATIONS) {
  test(`HU-GEN-002 · Foco y nombre de la pestaña al llegar a ${path}`, async ({ page }) => {
    await storeSession(page, claims);
    await page.goto(path);
    await expect(heading(page, title)).toBeFocused();
    await expect(heading(page, title)).toHaveCSS('outline-style', 'none');
    await expect(page).toHaveTitle(tab);
    // Cambiar el idioma traduce la pestaña y no mueve el foco.
    const language = page.getByRole('combobox');
    await language.focus();
    await language.selectOption('en');
    await expect(page).toHaveTitle(tab.replace('Hoy en', 'Today at'));
    await expect(language).toBeFocused();
  });

  test(`HU-GEN-002 · Sin conexión en ${path}`, async ({ page, context }) => {
    await storeSession(page, claims);
    await page.goto(path);
    await expect(heading(page, title)).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByText('Sin conexión', { exact: true })).toBeVisible();
    await expect(heading(page, title)).toBeVisible();
  });

  for (const [width, height] of [
    [375, 667],
    [820, 1180],
    [1440, 900],
  ] as const) {
    test(`HU-GEN-002 · Diseño y accesibilidad de ${path} a ${String(width)} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await storeSession(page, claims);
      await page.goto(path);
      await expect(heading(page, title)).toBeVisible();
      await expectNoAxeProblems(page);
      const extra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(extra).toBe(0);
      expect(await page.evaluate(shortTargets)).toEqual([]);
    });
  }
}

test('HU-GEN-002 · Al llegar desde otra pantalla cambian el foco y la pestaña', async ({
  page,
}) => {
  await openRegister(page);
  await expect(page).not.toHaveTitle('Katinails');
  await page.getByRole('link', { name: 'Katinails, ir al inicio' }).click();
  await expect(heading(page, 'Katinails')).toBeFocused();
  await expect(page).toHaveTitle('Katinails');
});
