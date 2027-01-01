import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory, createRouter } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routeTree } from '../routeTree.gen.ts';
import { finishOnboarding, startOnboarding } from './onboarding.ts';
import { SESSION_KEY } from './session-key.ts';
import { openBrowser, sessionOf } from './testing-browser.ts';

vi.mock('./session.ts', () => ({ readAccessToken: () => Promise.resolve(undefined) }));
vi.mock('../i18n/index.ts', () => ({ localePreference: { closeAccount: vi.fn() } }));

const ADMIN = { sub: 'eva', user_role: 'admin', aal: 'aal2' };

let phone: ReturnType<typeof openBrowser>['phone'];
beforeEach(() => {
  ({ phone } = openBrowser());
  // El router lo pide para navegar como en el navegador.
  vi.stubGlobal('window', {});
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Abre una dirección con el router de la app y dice dónde termina. */
async function arriveAt(path: string): Promise<string> {
  const router = createRouter({
    routeTree,
    context: { queryClient: new QueryClient() },
    history: createMemoryHistory({ initialEntries: [path] }),
    isServer: false,
  });
  await router.load();
  // Siempre reemplaza: "Atrás" no vuelve a una pantalla que no se puede ver.
  expect(router.history.length).toBe(1);
  return decodeURIComponent(router.state.location.href);
}

describe('HU-CUE-020 · Sin terminar el primer paso', () => {
  beforeEach(() => {
    phone.setItem(SESSION_KEY, sessionOf('ana'));
    startOnboarding({ firstNames: 'Ana', lastNames: 'Pérez', isRestarted: false });
  });

  it.each([
    ['/', '/complete-profile'],
    ['/?design=flores&step=5', '/complete-profile?returnTo=/?design=flores&step=5'],
    ['/profile', '/complete-profile?returnTo=/profile'],
    ['/register?returnTo=/profile', '/complete-profile?returnTo=/profile'],
    ['/recover', '/complete-profile'],
    // Va antes que los documentos nuevos.
    ['/legal-update?returnTo=/profile', '/complete-profile?returnTo=/profile'],
    ['/legal-update?returnTo=https://sitio.com', '/complete-profile'],
    ['/admin/today', '/complete-profile?returnTo=/admin/today'],
    ['/complete-profile?returnTo=/profile', '/complete-profile?returnTo=/profile'],
  ])('HU-CUE-020 · %s lleva a %s', async (path, destination) => {
    expect(await arriveAt(path)).toBe(destination);
  });

  it.each(['/terms', '/privacy'])('HU-CUE-020 · %s se puede leer', async (path) => {
    expect(await arriveAt(path)).toBe(path);
  });

  it.each([
    ['/complete-profile', '/'],
    ['/complete-profile?returnTo=/profile', '/profile'],
    ['/profile', '/profile'],
  ])('HU-CUE-020 · al terminarlo, %s lleva a %s', async (path, destination) => {
    finishOnboarding();
    expect(await arriveAt(path)).toBe(destination);
  });

  it('HU-CUE-020 · sin sesión hay que entrar, y se recuerda el destino', async () => {
    phone.removeItem(SESSION_KEY);
    expect(await arriveAt('/complete-profile?returnTo=/profile')).toBe('/login?returnTo=/profile');
    expect(await arriveAt('/')).toBe('/');
  });
});

it('HU-CUE-020 · El personal no tiene primer paso', async () => {
  const token = `cabecera.${btoa(JSON.stringify(ADMIN))}.firma`;
  phone.setItem(SESSION_KEY, JSON.stringify({ access_token: token }));
  expect(await arriveAt('/complete-profile')).toBe('/admin/today');
});
