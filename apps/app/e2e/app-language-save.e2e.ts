import {
  chooseWithKeyboard,
  heading,
  mockSaveError,
  retryButton,
  saveNotice,
  selector,
  storedLocale,
  watchSaves,
} from './support/locale.ts';
import {
  ACCOUNT_LOCALE,
  API,
  expect,
  fillForm,
  hold,
  mockAccountLocale,
  mockCreated,
  openRegister,
  REQUEST_ID,
  storeSession,
  submitButton,
  test,
  watchRegistrations,
} from './support/register.ts';

// cspell:ignore internetdisconnected

const EN_TITLE = 'What’s your name?';
const isSaved = async (page: Parameters<typeof storedLocale>[0]) => {
  const { account } = await storedLocale(page);
  return account !== null && account.pendingKey === undefined;
};

test('HU-GEN-007 · Error al guardar', async ({ page }) => {
  const saves = watchSaves(page);
  await storeSession(page);
  await mockSaveError(page, 500, 'internal_error');
  await openRegister(page);
  await selector(page).focus();
  await selector(page).selectOption('en');
  await expect(heading(page, EN_TITLE)).toBeVisible();
  await expect(saveNotice(page)).toContainText(
    `We couldn’t save your language. Try again. Code: ${REQUEST_ID}`,
  );
  await expect(selector(page)).toBeFocused();
  // En español, el mensaje de la historia.
  await selector(page).selectOption('es');
  await expect(saveNotice(page)).toContainText(
    `No pudimos guardar tu idioma. Intenta de nuevo. Código: ${REQUEST_ID}`,
  );
  await expect(heading(page, '¿Cómo te llamas?')).toBeVisible();

  // El mismo error otra vez: el aviso y el foco siguen en su lugar.
  await expect.poll(() => saves.length).toBe(2);
  await retryButton(page).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => saves.length).toBe(3);
  await expect(retryButton(page)).toHaveAttribute('aria-busy', 'false');
  await expect(retryButton(page)).toBeFocused();
  // Al guardar, el aviso se va y el foco pasa al selector.
  await mockAccountLocale(page, 'en');
  await page.keyboard.press('Enter');
  await expect(saveNotice(page)).toBeHidden();
  await expect(selector(page)).toBeFocused();
  expect(await isSaved(page)).toBe(true);
  const keys = saves.map(({ key }) => key);
  expect(keys[1]).not.toBe(keys[0]);
  expect(keys.slice(1)).toEqual([keys[1], keys[1], keys[1]]);
});

test('HU-GEN-007 · Error al guardar: con muchos intentos dice cuánto esperar', async ({ page }) => {
  await storeSession(page);
  await mockSaveError(page, 429, 'rate_limited', { retryAfter: 120 });
  await openRegister(page);
  await selector(page).selectOption('en');
  await expect(saveNotice(page)).toContainText(
    'We couldn’t save your language. Try again in 2 min',
  );
});

test('HU-GEN-007 · Error al guardar: sin respuesta no hay código', async ({ page }) => {
  await storeSession(page);
  await page.route(ACCOUNT_LOCALE, (route) => route.abort('connectionreset'));
  await openRegister(page);
  await selector(page).selectOption('en');
  await expect(saveNotice(page).getByRole('paragraph')).toHaveText(
    'We couldn’t save your language. Try again.',
  );
});

test('HU-GEN-007 · Error al guardar: sigue pendiente al recargar, con la misma llave', async ({
  page,
}) => {
  const saves = watchSaves(page);
  await storeSession(page);
  await mockSaveError(page, 500, 'internal_error');
  await openRegister(page);
  await selector(page).selectOption('en');
  await expect(saveNotice(page)).toBeVisible();
  await mockAccountLocale(page, 'es');
  await page.reload();
  await expect(heading(page, EN_TITLE)).toBeVisible();
  await expect.poll(() => isSaved(page)).toBe(true);
  await expect(saveNotice(page)).toBeHidden();
  expect(saves).toHaveLength(2);
  expect(saves[1]).toEqual(saves[0]);
});

test('HU-GEN-007 · Error al guardar: con la sesión rechazada avisa y sigue pendiente', async ({
  page,
}) => {
  await storeSession(page);
  await mockSaveError(page, 401, 'unauthorized');
  await openRegister(page);
  await selector(page).selectOption('en');
  await expect(saveNotice(page)).toContainText(`Try again. Code: ${REQUEST_ID}`);
  const { phone, account } = await storedLocale(page);
  expect(phone).toBeNull();
  expect(account?.locale).toBe('en');
  expect(account?.pendingKey).toBeTruthy();
});

test('HU-GEN-007 · Sin conexión', async ({ page, context }) => {
  const saves = watchSaves(page);
  await storeSession(page);
  await openRegister(page);
  // Los textos quedan descargados, como los deja el service worker, que aquí está bloqueado.
  for (const [locale, title] of [
    ['en', EN_TITLE],
    ['es', '¿Cómo te llamas?'],
  ] as const) {
    await selector(page).selectOption(locale);
    await expect(heading(page, title)).toBeVisible();
    await expect.poll(() => isSaved(page)).toBe(true);
  }
  expect(saves).toHaveLength(2);

  await context.setOffline(true);
  await expect(page.getByText('Sin conexión', { exact: true })).toBeVisible();
  await selector(page).selectOption({ label: 'English' });
  await expect(heading(page, EN_TITLE)).toBeVisible();
  const pendingKey = (await storedLocale(page)).account?.pendingKey;
  expect(pendingKey).toBeTruthy();
  await page.waitForTimeout(500);
  expect(saves).toHaveLength(2);
  await expect(saveNotice(page)).toBeHidden();

  await context.setOffline(false);
  await expect.poll(() => isSaved(page)).toBe(true);
  expect(saves.slice(2)).toEqual([{ locale: 'en', key: pendingKey }]);
  await expect(saveNotice(page)).toBeHidden();
});

test('HU-GEN-007 · Sin conexión: un corte durante el envío repite la llave', async ({
  page,
  context,
}) => {
  const saves = watchSaves(page);
  await storeSession(page);
  await openRegister(page);
  await page.route(ACCOUNT_LOCALE, async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fallback();
      return;
    }
    await context.setOffline(true);
    await route.abort('internetdisconnected');
  });
  await selector(page).selectOption('en');
  await expect(page.getByText('No connection', { exact: true })).toBeVisible();
  await expect.poll(() => saves.length).toBe(1);
  await expect(saveNotice(page)).toBeHidden();
  await mockAccountLocale(page, 'es');
  await context.setOffline(false);
  await expect.poll(() => isSaved(page)).toBe(true);
  expect(saves).toHaveLength(2);
  expect(saves[1]).toEqual(saves[0]);
});

test('HU-GEN-007 · Sin los textos del idioma, todo queda como estaba', async ({ page }) => {
  await openRegister(page);
  await page.route(/\/assets\/pt-.*\.js$/, (route) => route.abort());
  await selector(page).selectOption('pt');
  await expect(selector(page)).toHaveValue('es');
  await expect(heading(page, '¿Cómo te llamas?')).toBeVisible();
  expect(await storedLocale(page)).toEqual({ phone: null, account: null });
});

test('HU-GEN-007 · Dos elecciones seguidas: se guarda la última', async ({ page }) => {
  const saves = watchSaves(page);
  await storeSession(page);
  await openRegister(page);
  const release = await hold(page, ACCOUNT_LOCALE);
  await chooseWithKeyboard(page, 'ArrowDown');
  await expect(heading(page, EN_TITLE)).toBeVisible();
  await chooseWithKeyboard(page, 'ArrowDown');
  await expect(selector(page)).toHaveValue('pt');
  release();
  await expect.poll(() => saves.at(-1)?.locale).toBe('pt');
  await expect.poll(() => isSaved(page)).toBe(true);
  expect((await storedLocale(page)).account?.locale).toBe('pt');
});

test('HU-GEN-007 · Al registrarse, la cuenta queda con el idioma que se ve', async ({ page }) => {
  const saves = watchSaves(page);
  await openRegister(page);
  await fillForm(page);
  const release = await hold(page, API);
  const sent = page.waitForRequest(API);
  await submitButton(page).click();
  // Cambia de idioma mientras se crea la cuenta, que se envió en español.
  expect((await sent).postDataJSON()).toMatchObject({ locale: 'es' });
  await selector(page).selectOption('en');
  await expect(heading(page, 'Last step')).toBeVisible();
  release();
  await expect(heading(page, 'Verify your email')).toBeVisible();
  await expect.poll(() => isSaved(page)).toBe(true);
  expect(saves.map(({ locale }) => locale)).toEqual(['en']);
});

test('HU-GEN-007 · Al registrarse, cambiar de idioma y reintentar continúa el mismo envío', async ({
  page,
}) => {
  const saves = watchSaves(page);
  const sent = watchRegistrations(page);
  await openRegister(page);
  await fillForm(page);
  // La cuenta pudo crearse en español, pero la respuesta se perdió.
  await page.route(API, (route) => route.abort('connectionreset'));
  await submitButton(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await selector(page).selectOption('en');
  await mockCreated(page);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(heading(page, 'Verify your email')).toBeVisible();
  await expect.poll(() => isSaved(page)).toBe(true);
  expect(sent).toHaveLength(2);
  expect(sent[0]?.body['locale']).toBe('es');
  expect(sent[1]).toEqual(sent[0]);
  expect(saves.map(({ locale }) => locale)).toEqual(['en']);
});
