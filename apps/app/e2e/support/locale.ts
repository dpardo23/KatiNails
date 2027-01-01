import type { Page } from '@playwright/test';
import { ACCOUNT_LOCALE, expect, mockApiError } from './register.ts';

export const NAMES = { es: 'Español', en: 'English', pt: 'Português' } as const;

const PHONE_KEY = 'katinails.locale';
const ACCOUNT_KEY = 'katinails.account-locale';

export const selector = (page: Page) => page.getByRole('combobox').and(page.locator('#language'));
export const heading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true });

export const mockSaveError = (page: Page, status: number, error: string, details = {}) =>
  mockApiError(page, status, error, details, ACCOUNT_LOCALE);

/** Idioma y llave de cada guardado que sale del teléfono. */
export function watchSaves(page: Page) {
  const saves: { locale: unknown; key: string | undefined }[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'PUT' || !request.url().endsWith('/account/locale')) return;
    const { locale } = request.postDataJSON() as { locale: unknown };
    saves.push({ locale, key: request.headers()['idempotency-key'] });
  });
  return saves;
}

/** Lo que el teléfono guarda del idioma. */
export const storedLocale = (page: Page) =>
  page.evaluate(
    ([phone, account]) => ({
      phone: localStorage.getItem(phone),
      account: JSON.parse(localStorage.getItem(account) ?? 'null') as {
        locale: string;
        pendingKey?: string;
      } | null,
    }),
    [PHONE_KEY, ACCOUNT_KEY] as const,
  );

/** Elige con el teclado: abre la lista, baja y confirma. */
export async function chooseWithKeyboard(page: Page, steps: 'ArrowDown' | 'ArrowUp', times = 1) {
  await selector(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('option:focus')).toHaveCount(1);
  for (let step = 0; step < times; step += 1) await page.keyboard.press(steps);
  await page.keyboard.press('Enter');
}

export const saveNotice = (page: Page) => page.getByRole('alert');
export const retryButton = (page: Page) =>
  saveNotice(page).getByRole('button', { name: /^(Intentar de nuevo|Try again|Tentar de novo)$/ });
