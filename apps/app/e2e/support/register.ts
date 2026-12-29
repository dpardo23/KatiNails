// cspell:ignore framenavigated
import { test as base, expect, type Page, type Route } from '@playwright/test';
import { mockGoogle } from './google-library.ts';

export { expect };

export const REQUEST_ID = 'abc12300-0000-4000-8000-000000000000';
export const ACCOUNT_ID = 'def45600-0000-4000-8000-000000000000';
export const PASSWORD = 'luna verde de enero';
export const API = '**/functions/v1/api/registrations';
export const ACCOUNT_LOCALE = '**/functions/v1/api/account/locale';
export const PROFILE = '**/rest/v1/profiles*';
export const SESSION_KEY = 'katinails.session';
export const PWNED = 'https://api.pwnedpasswords.com/range/*';
export const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js*';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*, authorization',
  'access-control-allow-methods': 'GET, POST, PUT',
  'access-control-expose-headers': 'x-request-id',
  'x-request-id': REQUEST_ID,
};

/** Turnstile de mentira: ocupa el alto del real y da una ficha distinta cada vez. */
const FAKE_TURNSTILE = `
  (() => {
    let count = 0;
    let options;
    const solve = () => setTimeout(() => options.callback('ficha-' + ++count), 20);
    window.turnstile = {
      render(container, given) { options = given; container.dataset.sitekey = given.sitekey; solve(); return 'w1'; },
      reset: solve,
      remove() {},
    };
  })();
`;

/** Token de una clienta. Cada prueba cambia los datos que necesita. */
export function fakeJwt(claims: Record<string, unknown> = {}): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: 'u1', exp, user_role: 'client', ...claims })}.${Buffer.from('firma').toString('base64url')}`;
}

async function fulfillJson(route: Route, status: number, json: unknown) {
  if (route.request().method() === 'OPTIONS') {
    await route.fulfill({ status: 204, headers: CORS });
    return;
  }
  await route.fulfill({ status, headers: CORS, json });
}

/** Simula lo que responde un comando de la API: el registro si no se dice otro. */
export async function mockApi(page: Page, status: number, json: unknown, url = API) {
  await page.unroute(url);
  await page.route(url, (route) => fulfillJson(route, status, json));
}

export const mockApiError = (page: Page, status: number, error: string, details = {}, url = API) =>
  mockApi(page, status, { error, request_id: REQUEST_ID, ...details }, url);

/** Respuesta con la sesión abierta: la misma en el registro y al entrar. */
export const signedIn = (claims?: Record<string, unknown>) => ({
  session: {
    access_token: fakeJwt(claims),
    refresh_token: 'refresco',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: 'bearer',
  },
  accountId: ACCOUNT_ID,
  email: 'ana@correo.com',
  emailVerified: false,
});

export const mockCreated = (page: Page, claims?: Record<string, unknown>) =>
  mockApi(page, 201, signedIn(claims));

/** Idioma de la cuenta: lo que se guarda es lo que se lee después. */
export async function mockAccountLocale(page: Page, locale: string) {
  let saved = locale;
  await page.unroute(PROFILE);
  await page.route(PROFILE, (route) => fulfillJson(route, 200, [{ locale: saved }]));
  await page.unroute(ACCOUNT_LOCALE);
  await page.route(ACCOUNT_LOCALE, async (route) => {
    const request = route.request();
    if (request.method() === 'PUT') saved = (request.postDataJSON() as { locale: string }).locale;
    await fulfillJson(route, 200, { locale: saved });
  });
}

/** Deja una sesión guardada, como si la persona volviera a abrir la app. */
export async function storeSession(
  page: Page,
  claims: Record<string, unknown> = {},
  expiresIn = 3600,
) {
  const expiresAt = Math.floor(Date.now() / 1000) + expiresIn;
  const session = {
    access_token: fakeJwt({ exp: expiresAt, ...claims }),
    refresh_token: 'refresco',
    expires_in: 3600,
    expires_at: expiresAt,
    token_type: 'bearer',
    user: { id: ACCOUNT_ID, aud: 'authenticated', email: 'ana@correo.com' },
  };
  // Se guarda una vez, desde una página sin la app: así se ve si la app la borra.
  await page.route('**/en-blanco', (route) =>
    route.fulfill({ contentType: 'text/html', body: '' }),
  );
  await page.goto('/en-blanco');
  await page.evaluate(
    ([key, value]) => {
      localStorage.setItem(key, value);
    },
    [SESSION_KEY, JSON.stringify(session)] as const,
  );
}

/** Detiene las respuestas de una dirección hasta llamar a la función que devuelve. */
export async function hold(page: Page, url: string) {
  let release: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => (release = resolve));
  await page.route(url, async (route) => {
    await wait;
    await route.fallback();
  });
  return release;
}

/** Cuerpo y llave de cada registro enviado. */
export function watchRegistrations(page: Page) {
  const sent: {
    body: Record<string, unknown>;
    key: string | undefined;
    region: string | undefined;
  }[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST' || !request.url().endsWith('/registrations')) return;
    const headers = request.headers();
    sent.push({
      body: request.postDataJSON() as Record<string, unknown>,
      key: headers['idempotency-key'],
      region: headers['x-region'],
    });
  });
  return sent;
}

export const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
export const nextButton = (page: Page) => page.getByRole('button', { name: 'Continuar' });
export const question = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true });
export const submitButton = (page: Page) => page.getByRole('button', { name: 'Crear cuenta' });
export const acceptLegal = (page: Page) => page.getByRole('checkbox', { name: /Acepto los/ });

/** Toca la casilla sin tocar sus enlaces. */
export const accept = (page: Page) => acceptLegal(page).check();

export async function fillPassword(page: Page, password = PASSWORD) {
  await field(page, 'Contraseña').fill(password);
}

/** "Continuar" con la pregunta vacía. Recién aparecida lo ignora: sería un doble toque. */
export async function continueEmpty(page: Page, error: string) {
  await expect(async () => {
    await nextButton(page).click();
    await expect(page.locator(error)).not.toBeEmpty({ timeout: 300 });
  }).toPass();
}

/** Abre el registro y espera a que la app arranque: otra navegación no se cruza con la suya. */
export async function openRegister(page: Page, search = '') {
  await page.goto(`/register${search}`);
  await expect(page.getByText('Comprobación de seguridad lista')).toBeAttached();
}

export async function reachEmail(page: Page) {
  await field(page, 'Nombres').fill('Ana María');
  await field(page, 'Apellidos').fill('Pérez Rojas');
  await nextButton(page).click();
}

export async function reachPassword(page: Page) {
  await reachEmail(page);
  await field(page, 'Correo').fill('ana@correo.com');
  await nextButton(page).click();
}

export async function reachFinish(page: Page, password = PASSWORD) {
  await reachPassword(page);
  await fillPassword(page, password);
  await nextButton(page).click();
  await expect(question(page, 'Último paso')).toBeVisible();
}

/** Responde todas las preguntas y queda en "Crear cuenta". */
export async function fillForm(page: Page) {
  await reachFinish(page);
  await page.getByRole('radio', { name: 'Soy mayor de 18 años' }).check();
  await accept(page);
}

/** Con la cuenta creada, pasa por la pantalla del código sin verificar. */
export async function skipCode(page: Page) {
  await expect(question(page, 'Verifica tu correo')).toBeVisible();
  await page.getByRole('button', { name: 'Más tarde' }).click();
}

/** Página con todos los servicios de afuera simulados. Un error de CSP o de la app falla la prueba. */
export const test = base.extend<{ accountLocale: string }>({
  accountLocale: ['es', { option: true }],
  page: async ({ page, accountLocale }, provide) => {
    const failures: string[] = [];
    page.on('console', (message) => {
      if (/content.security.policy/i.test(message.text())) failures.push(message.text());
    });
    // Al cambiar de página, WebKit da por error las solicitudes que esa salida corta. Fuera de ese
    // momento, el mismo mensaje es una solicitud sin simular.
    let isLeaving = false;
    page.on('request', (request) => {
      if (request.isNavigationRequest()) isLeaving = true;
    });
    page.on('framenavigated', () => {
      isLeaving = false;
    });
    page.on('pageerror', ({ message }) => {
      if (isLeaving && message.endsWith('due to access control checks.')) return;
      failures.push(message);
    });

    await page.route(TURNSTILE, (route) =>
      route.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE }),
    );
    await mockGoogle(page.context());
    await page.route(PWNED, (route) => route.fulfill({ headers: CORS, body: '' }));
    await page.route('**/auth/v1/user', (route) =>
      fulfillJson(route, 200, { id: 'u1', aud: 'authenticated', email: 'ana@correo.com' }),
    );
    await page.route('**/rest/v1/profile_contacts*', (route) =>
      fulfillJson(route, 200, [{ email: 'ana@correo.com', email_verified_at: null }]),
    );
    await mockAccountLocale(page, accountLocale);
    await mockCreated(page);
    await provide(page);
    expect(failures).toEqual([]);
  },
});
