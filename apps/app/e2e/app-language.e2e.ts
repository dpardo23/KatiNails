import type { Page } from '@playwright/test';
import { heading, NAMES, selector, storedLocale, watchSaves } from './support/locale.ts';
import {
  ACCOUNT_LOCALE,
  expect,
  field,
  hold,
  mockAccountLocale,
  mockApi,
  openRegister,
  PROFILE,
  storeSession,
  test,
} from './support/register.ts';

// cspell:words nomes você

const TITLES = { es: '¿Cómo te llamas?', en: 'What’s your name?', pt: 'Como você se chama?' };

/** Idiomas en los que la página llegó a verse, en orden. */
async function watchLanguages(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seenLanguages: seen });
    new MutationObserver(() => {
      const label = document.querySelector('.language > span')?.textContent;
      if (label && label !== seen.at(-1)) seen.push(label);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  return () =>
    page.evaluate(() => (window as unknown as { seenLanguages: string[] }).seenLanguages);
}

test.describe('HU-GEN-007 · navegador en portugués', () => {
  test.use({ locale: 'pt-BR' });

  test('HU-GEN-007 · Teléfono en portugués', async ({ page }) => {
    const seen = await watchLanguages(page);
    await page.goto('/register');
    await expect(heading(page, TITLES.pt)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt');
    expect(await seen()).toEqual([NAMES.pt]);
  });
});

test.describe('HU-GEN-007 · navegador en inglés', () => {
  test.use({ locale: 'en-US' });

  test('HU-GEN-007 · Preferencia guardada', async ({ page }) => {
    const seen = await watchLanguages(page);
    await storeSession(page);
    // La primera vez espera a la cuenta; la segunda ya la tiene en el teléfono.
    for (let visit = 0; visit < 2; visit += 1) {
      await page.goto('/register');
      await expect(heading(page, TITLES.es)).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', 'es');
      expect(await seen()).toEqual([NAMES.es]);
    }
    // Lo de la cuenta no se mezcla con lo del teléfono.
    expect((await storedLocale(page)).phone).toBeNull();
  });

  test('HU-GEN-007 · Preferencia guardada: la app abre apenas llega el idioma', async ({
    page,
  }) => {
    // Con el reloj quieto, el tope de espera nunca se cumple.
    await page.clock.install();
    await storeSession(page);
    await page.clock.pauseAt(Date.now() + 60_000);
    await page.goto('/register');
    await expect(heading(page, TITLES.es)).toBeVisible();
  });

  test('HU-GEN-007 · Preferencia guardada: la conexión vuelve durante el arranque', async ({
    page,
  }) => {
    await storeSession(page);
    await mockApi(page, 400, {}, PROFILE);
    const release = await hold(page, '**/assets/en-*.js');
    const texts = page.waitForRequest('**/assets/en-*.js');
    await page.goto('/register', { waitUntil: 'commit' });
    // La lectura falló y la app todavía baja los textos del navegador.
    await texts;
    await mockAccountLocale(page, 'es');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    release();
    await expect(heading(page, TITLES.es)).toBeVisible();
  });

  test('HU-GEN-007 · Preferencia guardada: si la cuenta tarda, la app no espera más', async ({
    page,
  }) => {
    await storeSession(page);
    const release = await hold(page, PROFILE);
    await page.goto('/register');
    await expect(heading(page, TITLES.en)).toBeVisible();
    release();
    await expect(heading(page, TITLES.es)).toBeVisible();
    await expect(selector(page)).toHaveValue('es');
  });
});

test('HU-GEN-007 · Preferencia guardada: una lectura tardía no pisa lo elegido', async ({
  page,
}) => {
  await storeSession(page);
  // Se guarda "pt", pero la lectura que empezó antes todavía trae "es".
  await mockApi(page, 200, { locale: 'pt' }, ACCOUNT_LOCALE);
  const release = await hold(page, PROFILE);
  await openRegister(page);
  await selector(page).selectOption('pt');
  await expect
    .poll(async () => (await storedLocale(page)).account)
    .toEqual({ accountId: 'u1', locale: 'pt' });
  const answered = page.waitForResponse(PROFILE);
  release();
  expect(await (await answered).json()).toEqual([{ locale: 'es' }]);
  await page.waitForTimeout(300);
  await expect(heading(page, TITLES.pt)).toBeVisible();
  expect((await storedLocale(page)).account?.locale).toBe('pt');
});

test('HU-GEN-007 · Elección de una visitante', async ({ page, context }) => {
  const saves = watchSaves(page);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await openRegister(page);
  await selector(page).selectOption({ label: 'English' });
  await expect(heading(page, TITLES.en)).toBeVisible();
  expect(await storedLocale(page)).toEqual({ phone: 'en', account: null });
  await page.goto('/register');
  await expect(heading(page, TITLES.en)).toBeVisible();
  // Otra pestaña del mismo teléfono.
  const other = await context.newPage();
  await other.goto('/');
  await expect(selector(other)).toHaveValue('en');
  // No sale del teléfono, y sin sesión no se descarga el cliente de Supabase.
  expect(saves).toEqual([]);
  expect(requests.filter((url) => /\/session-|locale-api|\/rest\/v1/.test(url))).toEqual([]);
});

test('HU-GEN-007 · Cada idioma con su propio nombre', async ({ page }) => {
  await storeSession(page);
  await openRegister(page);
  const options = selector(page).locator('option');
  for (const locale of ['en', 'pt', 'es'] as const) {
    await selector(page).selectOption(locale);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(options).toHaveText(Object.values(NAMES));
    // El activo se dice con su nombre en la cabecera y, en la lista, con la marca del navegador.
    await expect(page.locator('.language > span')).toHaveText(NAMES[locale]);
    await expect(page.locator('option:checked')).toHaveText(NAMES[locale]);
  }
  await selector(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('option:focus')).toHaveCount(1);
  const mark = (name: string) =>
    options
      .filter({ hasText: name })
      .evaluate((option) => getComputedStyle(option, '::checkmark').visibility);
  expect(await mark(NAMES.es)).toBe('visible');
  expect(await mark(NAMES.en)).toBe('hidden');
});

test('HU-GEN-007 · Cambio sin recargar y sin perder lo escrito', async ({ page }) => {
  await openRegister(page);
  await field(page, 'Nombres').fill('María');
  await page.evaluate(() => Object.assign(window, { isSamePage: true }));
  await selector(page).selectOption({ label: 'Português' });
  await expect(heading(page, TITLES.pt)).toBeVisible();
  await expect(field(page, 'Nomes')).toHaveValue('María');
  expect(await page.evaluate(() => 'isSamePage' in window)).toBe(true);
});

test('HU-GEN-007 · El idioma elegido con sesión se guarda en la cuenta', async ({ page }) => {
  const saves = watchSaves(page);
  await storeSession(page);
  await openRegister(page);
  const release = await hold(page, ACCOUNT_LOCALE);
  await selector(page).selectOption('en');
  // La pantalla cambia sin esperar a la API.
  await expect(heading(page, TITLES.en)).toBeVisible();
  release();
  await expect.poll(async () => (await storedLocale(page)).account?.pendingKey).toBeUndefined();
  expect(saves.map(({ locale }) => locale)).toEqual(['en']);
  // Aunque el teléfono olvide todo, la cuenta lo recuerda.
  await page.evaluate(() => {
    localStorage.removeItem('katinails.account-locale');
  });
  await page.reload();
  await expect(heading(page, TITLES.en)).toBeVisible();
  expect((await storedLocale(page)).phone).toBeNull();
});
