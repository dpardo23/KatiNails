import { createHash } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, mockApi, mockApiError, signedIn } from './register.ts';

export const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client';
export const GOOGLE_SESSIONS = '**/functions/v1/api/sessions/google';

export const googleSlot = (page: Page) => page.getByTestId('google');
export const googleButton = (page: Page) =>
  page.frameLocator('[data-testid=google] iframe').getByRole('button');

/** Con las medidas definitivas a la vista. */
export async function expectGoogleReady(page: Page) {
  await expect(googleSlot(page).locator('iframe')).toBeVisible();
  await expect(googleSlot(page).locator('[role=button]')).toHaveCount(0);
}

export const mockGoogleSignedIn = (
  page: Page,
  { claims = {}, ...details }: Record<string, unknown> = {},
) =>
  mockApi(
    page,
    201,
    {
      ...signedIn(claims as Record<string, unknown>),
      emailVerified: true,
      needsOnboarding: false,
      accountClaimed: false,
      ...details,
    },
    GOOGLE_SESSIONS,
  );
export const mockGoogleError = (page: Page, status: number, error: string, details = {}) =>
  mockApiError(page, status, error, details, GOOGLE_SESSIONS);

export async function openGoogle(page: Page): Promise<Page> {
  await expectGoogleReady(page);
  const popup = page.waitForEvent('popup');
  await googleButton(page).click();
  return popup;
}

/** Toca el botón y elige la cuenta en la ventana de Google. */
export async function chooseAccount(page: Page) {
  const popup = await openGoogle(page);
  await popup.getByRole('button', { name: 'Ana Pérez' }).click();
}

/** Entrega un token sin la ventana, por ejemplo el mismo dos veces. */
export const deliver = (page: Page, credential: string) =>
  page.evaluate((token) => {
    const { callback } = window.fakeGoogle.initialized.at(-1) as {
      callback: (response: { credential: string }) => void;
    };
    callback({ credential: token });
  }, credential);

/** Lo que recibió la biblioteca. */
export const googleCalls = (page: Page) =>
  page.evaluate(() => {
    const { initialized, drawn } = window.fakeGoogle;
    return {
      initialized: initialized.map(({ client_id, nonce }) => ({ client_id, nonce: String(nonce) })),
      drawn,
    };
  });

export const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
