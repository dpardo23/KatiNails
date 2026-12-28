import type { Role } from '@katinails/domain';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, isRedirect } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routeTree } from '../routeTree.gen.ts';
import { homeRouteFor, requireRole, requireSignedOut, signedInRoute } from './home-route.ts';
import { SESSION_KEY } from './session-key.ts';

const readAccessToken = vi.hoisted(() => vi.fn<() => Promise<string | undefined>>());
vi.mock('./session.ts', () => ({ readAccessToken }));

const encode = (claims: unknown) => btoa(JSON.stringify(claims));
const sessionWith = (claims: object, rest: object = {}) =>
  JSON.stringify({ access_token: `cabecera.${encode(claims)}.firma`, ...rest });

function fakeStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

let permanent: ReturnType<typeof fakeStorage>;
let temporary: ReturnType<typeof fakeStorage>;

beforeEach(() => {
  permanent = fakeStorage();
  temporary = fakeStorage();
  vi.stubGlobal('localStorage', permanent);
  vi.stubGlobal('sessionStorage', temporary);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** A dónde lleva una ruta que pide ese rol, o `undefined` si la deja ver. */
function destinationOf(required: Role, origin = '/') {
  try {
    requireRole(required, origin);
    return undefined;
  } catch (error) {
    if (!isRedirect(error)) throw error;
    expect(error.options.replace).toBe(true);
    const { to, search } = error.options as unknown as {
      to: string;
      search?: { returnTo: string };
    };
    return search ? `${to}?returnTo=${search.returnTo}` : to;
  }
}

/** A dónde lleva "/login", o `undefined` si deja ver el formulario. */
async function loginDestination(origin?: string) {
  try {
    await requireSignedOut(origin);
    return undefined;
  } catch (error) {
    if (!isRedirect(error)) throw error;
    expect(error.options.replace).toBe(true);
    return error.options.href;
  }
}

describe('HU-GEN-002 · Destino por rol', () => {
  it.each([
    ['client', undefined, '/'],
    ['client', '/appointments', '/appointments'],
    ['client', '/book', '/book'],
    ['employee', undefined, '/staff/today'],
    ['admin', undefined, '/admin/today'],
    // El personal va siempre a su panel.
    ['employee', '/appointments', '/staff/today'],
    ['admin', '/staff/today', '/admin/today'],
  ] as const)('HU-GEN-002 · %s con origen %j va a %s', (role, origin, destination) => {
    expect(homeRouteFor(role, origin)).toBe(destination);
  });
});

describe('HU-GEN-002 · Solo orígenes internos', () => {
  it.each([
    ['https://otro-sitio.com', '/'],
    ['//otro-sitio.com', '/'],
    ['/login', '/'],
    ['/recover', '/'],
    ['/appointments/123', '/appointments/123'],
  ])('HU-GEN-002 · la clienta con origen %s va a %s', (origin, destination) => {
    expect(homeRouteFor('client', origin)).toBe(destination);
  });
});

describe('HU-CUE-003 · Destino con la sesión abierta', () => {
  it.each([
    ['client', 'aal1', undefined, '/'],
    ['client', 'aal1', '/?step=5', '/?step=5'],
    ['client', 'aal1', '//otro-sitio.com', '/'],
    ['employee', 'aal2', '/?step=5', '/staff/today'],
    ['admin', 'aal2', undefined, '/admin/today'],
    // Todavía sin panel: ni siquiera el que pide la dirección.
    ['employee', 'aal1', '/staff/today', '/'],
    ['admin', 'aal1', '/admin/today', '/'],
    ['backup', 'aal2', '/?step=5', '/'],
  ])('HU-CUE-003 · %s con %s y origen %j va a %s', (role, aal, origin, destination) => {
    temporary.setItem(SESSION_KEY, sessionWith({ user_role: role, aal }));
    expect(signedInRoute(origin)).toBe(destination);
  });

  it('HU-CUE-003 · sin sesión va a /', () => {
    expect(signedInRoute('/?step=5')).toBe('/');
  });
});

describe('HU-CUE-003 · Abrir /login', () => {
  const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;
  const store = (claims: object) => {
    permanent.setItem(SESSION_KEY, sessionWith({ exp: inSeconds(60), aal: 'aal1', ...claims }));
  };
  const renewed = `cabecera.${encode({ user_role: 'client' })}.firma`;

  beforeEach(() => {
    readAccessToken.mockReset().mockResolvedValue(undefined);
  });

  it.each([
    ['client', 'aal1', undefined, '/'],
    ['client', 'aal1', '/?design=flores&step=5', '/?design=flores&step=5'],
    ['employee', 'aal2', '/?step=5', '/staff/today'],
    ['admin', 'aal2', undefined, '/admin/today'],
    ['admin', 'aal1', '/admin/today', '/'],
  ])('HU-CUE-003 · %s con %s y origen %j va a %s', async (role, aal, origin, destination) => {
    store({ user_role: role, aal });
    expect(await loginDestination(origin)).toBe(destination);
    expect(readAccessToken).not.toHaveBeenCalled();
  });

  it.each([
    ['sin sesión', null],
    ['con el JSON roto', '{'],
    ['con un token ilegible', '{"access_token":"a.%%%.c"}'],
    ['sin rol', sessionWith({ exp: inSeconds(60) })],
    ['con un rol técnico', sessionWith({ exp: inSeconds(60), user_role: 'backup', aal: 'aal2' })],
  ])('HU-CUE-003 · %s se ve el formulario', async (_case, session) => {
    if (session !== null) permanent.setItem(SESSION_KEY, session);
    expect(await loginDestination()).toBeUndefined();
    expect(readAccessToken).not.toHaveBeenCalled();
  });

  it.each([
    ['se renueva', () => Promise.resolve(renewed), '/'],
    ['ya no existe', () => Promise.resolve(undefined), undefined],
    ['se renueva sin rol', () => Promise.resolve('a.b.c'), undefined],
    ['no se puede renovar sin red', () => Promise.reject(new Error('red')), undefined],
  ])('HU-CUE-003 · con la sesión vencida que %s', async (_case, renew, destination) => {
    store({ user_role: 'client', exp: inSeconds(-60) });
    readAccessToken.mockImplementation(renew);
    expect(await loginDestination()).toBe(destination);
  });

  it('HU-CUE-003 · si renovar la sesión tarda, se ve el formulario', async () => {
    vi.useFakeTimers();
    try {
      store({ user_role: 'client', exp: inSeconds(-60) });
      readAccessToken.mockReturnValue(new Promise(() => undefined));
      const destination = loginDestination();
      await vi.advanceTimersByTimeAsync(3000);
      expect(await destination).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('HU-CUE-003 · Sin sesión en una ruta del personal', () => {
  it.each(['employee', 'admin'] as const)('HU-CUE-003 · la de %s lleva a /login', (required) => {
    expect(destinationOf(required, '/staff/agenda?day=2')).toBe(
      '/login?returnTo=/staff/agenda?day=2',
    );
  });
});

describe('HU-GEN-002 · Ruta de otro rol', () => {
  it.each([
    ['client', '/admin/today', 'admin', '/'],
    ['client', '/staff/agenda', 'employee', '/'],
    ['employee', '/admin/settings', 'admin', '/staff/today'],
    ['employee', '/appointments', 'client', '/staff/today'],
    ['admin', '/appointments', 'client', '/admin/today'],
    ['admin', '/book', 'client', '/admin/today'],
    // Sin herencia: la admin tiene su propio panel.
    ['admin', '/staff/today', 'employee', '/admin/today'],
  ] as const)('HU-GEN-002 · %s en %s, que pide %s, va a %s', (role, _path, required, to) => {
    const aal = role === 'client' ? 'aal1' : 'aal2';
    permanent.setItem(SESSION_KEY, sessionWith({ user_role: role, aal }));
    expect(destinationOf(required)).toBe(to);
  });

  it.each([
    ['client', 'aal1'],
    ['employee', 'aal2'],
    ['admin', 'aal2'],
  ] as const)('HU-GEN-002 · %s con %s ve las rutas de su rol', (role, aal) => {
    temporary.setItem(SESSION_KEY, sessionWith({ user_role: role, aal }));
    expect(destinationOf(role)).toBeUndefined();
  });

  it.each([
    ['employee', 'employee', 'aal1'],
    ['employee', 'admin', 'aal1'],
    ['admin', 'admin', undefined],
    ['admin', 'employee', 'aal1'],
  ] as const)('HU-GEN-002 · %s en una ruta de %s con %s va a /', (role, required, aal) => {
    permanent.setItem(SESSION_KEY, sessionWith({ user_role: role, aal }));
    expect(destinationOf(required)).toBe('/');
  });

  it.each([
    ['con el JSON roto', '{'],
    ['con null', 'null'],
    ['sin token', '{}'],
    ['con un token ilegible', '{"access_token":"a.%%%.c"}'],
    ['con un rol técnico', sessionWith({ user_role: 'backup', aal: 'aal2' })],
  ])('HU-GEN-002 · %s va a /', (_case, session) => {
    permanent.setItem(SESSION_KEY, session);
    expect(destinationOf('admin')).toBe('/');
  });

  it('HU-GEN-002 · con el almacenamiento bloqueado no hay sesión: va a /login', () => {
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
    };
    vi.stubGlobal('sessionStorage', blocked);
    vi.stubGlobal('localStorage', blocked);
    expect(destinationOf('admin', '/admin/today')).toBe('/login?returnTo=/admin/today');
  });
});

it('HU-GEN-002 · Con dos sesiones guardadas vale la de la pestaña', () => {
  permanent.setItem(SESSION_KEY, sessionWith({ user_role: 'admin', aal: 'aal2' }));
  temporary.setItem(SESSION_KEY, sessionWith({ user_role: 'employee', aal: 'aal2' }));
  expect(destinationOf('employee')).toBeUndefined();
  expect(destinationOf('admin')).toBe('/staff/today');
});

it('HU-GEN-002 · El destino sale del rol del token, no de lo escrito a mano', () => {
  const admin = { user_role: 'admin', role: 'admin', aal: 'aal2' };
  permanent.setItem(
    SESSION_KEY,
    sessionWith(
      { user_role: 'client', aal: 'aal1', user_metadata: admin },
      { ...admin, user: { ...admin, app_metadata: admin, user_metadata: admin } },
    ),
  );
  expect(destinationOf('admin')).toBe('/');
  expect(destinationOf('client')).toBeUndefined();
});

it('HU-GEN-002 · Ruta de otro rol y ruta inexistente responden igual', async () => {
  // El router lo pide para navegar como en el navegador.
  vi.stubGlobal('window', {});
  permanent.setItem(SESSION_KEY, sessionWith({ user_role: 'client', aal: 'aal1' }));
  const arrive = async (path: string) => {
    const router = createRouter({
      routeTree,
      context: { queryClient: new QueryClient() },
      history: createMemoryHistory({ initialEntries: [path] }),
      isServer: false,
    });
    await router.load();
    return {
      path: router.state.location.pathname,
      entries: router.history.length,
      screens: router.state.matches.map(({ routeId, status }) => [routeId, status]),
    };
  };
  const real = await arrive('/admin/today');
  expect(real.path).toBe('/');
  expect(await arrive('/admin/no-existe')).toEqual(real);
});
