import type { Page } from '@playwright/test';
import { deliver, expectGoogleReady, mockGoogleSignedIn } from './google.ts';
import { accept, expect, fakeJwt, field, mockApi, mockApiError, PROFILE } from './register.ts';
import { LOGIN_FOR_DESIGN } from './session.ts';

export const ONBOARDINGS = '**/functions/v1/api/google-registrations';
export const ONBOARDING_PATH = '/google-registrations';
/** A donde llega quien había armado su cita. */
export const ONBOARDING = `/complete-profile?${new URLSearchParams({ returnTo: '/?design=flores&step=5' }).toString()}`;
const CONTACTS = '**/rest/v1/profile_contacts*';

export const welcome = (page: Page, name = 'Te damos la bienvenida, Ana') =>
  page.getByRole('heading', { level: 1, name, exact: true });
export const startButton = (page: Page) => page.getByRole('button', { name: 'Empezar' });
export const country = (page: Page) => page.getByLabel('País', { exact: true });
export const adult = (page: Page) => page.getByRole('radio', { name: 'Soy mayor de 18 años' });
export const alertOf = (page: Page) => page.getByRole('alert');
const ANA = { given_name: 'Ana', family_name: 'Pérez' };

export const mockProfileCreated = (page: Page, profileComplete = true) =>
  mockApi(page, 201, { profileComplete }, ONBOARDINGS);
export const mockOnboardingError = (page: Page, status: number, error: string, details = {}) =>
  mockApiError(page, status, error, details, ONBOARDINGS);

/** Su perfil ya está en la base. */
export async function mockProfileExists(page: Page) {
  const contact = { email: 'ana@gmail.com', email_verified_at: '2026-12-31T12:00:00Z' };
  await mockApi(page, 200, [contact], CONTACTS);
  await mockApi(page, 200, [{ locale: 'es' }], PROFILE);
}

/** Una cuenta de Google recién creada: tiene sesión y ninguna fila en la base. */
export async function mockNewAccount(page: Page, isRestarted = false) {
  await mockGoogleSignedIn(page, {
    needsOnboarding: true,
    accountClaimed: isRestarted,
    claims: { session_id: 's1' },
  });
  await mockApi(page, 200, [], PROFILE);
  await mockApi(page, 200, [], CONTACTS);
  const user = {
    id: 'u1',
    aud: 'authenticated',
    email: 'ana@gmail.com',
    app_metadata: { provider: 'google', providers: ['google'] },
  };
  await mockApi(page, 200, user, '**/auth/v1/user');
}

/** Entra con el token que da Google, que trae el nombre de la persona. */
export async function signInWithGoogle(page: Page, names: object = ANA) {
  await expectGoogleReady(page);
  await deliver(page, fakeJwt({ ...names }));
}

interface Arrival {
  isRestarted?: boolean;
  names?: object;
  path?: string;
}

/** Entra con Google por primera vez y queda en el paso. */
export async function openOnboarding(
  page: Page,
  { isRestarted = false, names = ANA, path = LOGIN_FOR_DESIGN }: Arrival = {},
) {
  await mockNewAccount(page, isRestarted);
  await page.goto(path);
  await signInWithGoogle(page, names);
  await expect(field(page, 'Nombres')).toBeVisible();
}

/** Lo obligatorio: los nombres ya vienen de Google. */
export async function completeStep(page: Page) {
  await adult(page).check();
  await accept(page);
}
