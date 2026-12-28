import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_KEY } from './session-key.ts';
import { openBrowser, sessionOf, tokenFor } from './testing-browser.ts';

const NEW_TOKEN = `${tokenFor('ana')}-nueva`;

/** Contra el cliente de verdad: solo la red es simulada. */
describe('HU-CUE-004 · Revocar y renovar en el servidor', () => {
  const request = vi.fn<typeof fetch>();
  let browser: ReturnType<typeof openBrowser>;
  const session = { access_token: tokenFor('ana'), refresh_token: 'refresco' };
  const tokenAnswer = {
    access_token: NEW_TOKEN,
    refresh_token: 'otro',
    expires_in: 3600,
    token_type: 'bearer',
    user: { id: 'ana' },
  };
  /** Dirección y token de cada solicitud. */
  const asked = () =>
    request.mock.calls.map(([url, init]) => {
      const { pathname, search } = new URL(url as string);
      return [pathname + search, new Headers(init?.headers).get('authorization')];
    });
  /** Las que terminan aunque se cierre la app. */
  const survives = () => request.mock.calls.map(([, init]) => init?.keepalive);
  const load = () => import('./session.ts');
  const denied = () => Response.json({ error_code: 'bad_jwt', msg: 'x' }, { status: 403 });

  beforeEach(() => {
    vi.resetModules();
    browser = openBrowser();
    vi.stubGlobal('fetch', request);
    vi.stubEnv('VITE_SUPABASE_URL', 'https://auth.example');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'publica');
  });
  afterEach(() => {
    request.mockReset();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('HU-CUE-004 · con el token vigente, revoca solo esa sesión', async () => {
    request.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await (await load()).revokeSession(session);
    expect(asked()).toEqual([['/auth/v1/logout?scope=local', `Bearer ${tokenFor('ana')}`]]);
    expect(survives()).toEqual([true]);
  });

  it('HU-CUE-004 · con el token vencido, lo renueva, revoca y no guarda nada', async () => {
    request
      .mockResolvedValueOnce(denied())
      .mockResolvedValueOnce(Response.json(tokenAnswer))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const { readAccessToken, revokeSession } = await load();
    await revokeSession(session);
    expect(asked().map(([path]) => path)).toEqual([
      '/auth/v1/logout?scope=local',
      '/auth/v1/token?grant_type=refresh_token',
      '/auth/v1/logout?scope=local',
    ]);
    expect(request.mock.calls[1]?.[1]?.body).toBe('{"refresh_token":"refresco"}');
    expect(survives()).toEqual([true, true, true]);
    expect(asked()[2]?.[1]).toBe(`Bearer ${NEW_TOKEN}`);
    expect(browser.phone.getItem(SESSION_KEY)).toBeNull();
    expect(browser.tab.getItem(SESSION_KEY)).toBeNull();
    await expect(readAccessToken()).resolves.toBeUndefined();
  });

  it('HU-CUE-004 · si la renovación falla, no se reintenta ni se revoca', async () => {
    request.mockResolvedValueOnce(denied()).mockRejectedValue(new TypeError('sin red'));
    await (await load()).revokeSession(session).catch(() => undefined);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('HU-CUE-004 · sin red no se reintenta', async () => {
    request.mockRejectedValue(new TypeError('sin red'));
    await (await load()).revokeSession(session);
    expect(request).toHaveBeenCalledOnce();
  });

  describe('HU-CUE-004 · Reloj atrasado: la sesión parece vigente', () => {
    beforeEach(() => {
      const saved = JSON.parse(sessionOf('ana')) as object;
      const expiresAt = Math.floor(Date.now() / 1000) + 3600;
      browser.phone.setItem(
        SESSION_KEY,
        JSON.stringify({ ...saved, ...session, expires_at: expiresAt, user: { id: 'ana' } }),
      );
    });

    it('HU-CUE-004 · se renueva y queda guardada donde estaba', async () => {
      request.mockResolvedValueOnce(Response.json(tokenAnswer));
      await expect((await load()).renewAccessToken()).resolves.toBe(NEW_TOKEN);
      expect(browser.phone.getItem(SESSION_KEY)).toContain(NEW_TOKEN);
    });

    it('HU-CUE-004 · rechazada, no hay token', async () => {
      request.mockResolvedValue(
        Response.json({ error_code: 'refresh_token_not_found', msg: 'x' }, { status: 400 }),
      );
      await expect((await load()).renewAccessToken()).resolves.toBeUndefined();
    });

    it('HU-CUE-004 · con muchos intentos no es un rechazo: lanza', async () => {
      request.mockResolvedValue(Response.json({ msg: 'x' }, { status: 429 }));
      await expect((await load()).renewAccessToken()).rejects.toThrow();
      expect(browser.phone.getItem(SESSION_KEY)).toContain(session.access_token);
    });

    it('HU-CUE-004 · sin red, lanza y la sesión sigue guardada', async () => {
      vi.useFakeTimers();
      try {
        request.mockRejectedValue(new TypeError('sin red'));
        const failed = expect((await load()).renewAccessToken()).rejects.toThrow();
        await vi.advanceTimersByTimeAsync(60_000);
        await failed;
        expect(browser.phone.getItem(SESSION_KEY)).toContain(session.access_token);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
