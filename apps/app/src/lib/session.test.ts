import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_KEY } from './session-key.ts';
import type * as TabAccount from './tab-account.ts';
import { openBrowser, tokenFor } from './testing-browser.ts';

const NEW_TOKEN = `${tokenFor('ana')}-nueva`;

/** Contra el cliente de verdad: solo la red es simulada. */
describe('HU-CUE-004 · Revocar y renovar en el servidor', () => {
  const request = vi.fn<typeof fetch>();
  let browser: ReturnType<typeof openBrowser>;
  const session = { access_token: tokenFor('ana'), refresh_token: 'refresco' };
  /** Guardada y vigente. */
  const savedSession = () =>
    JSON.stringify({
      ...session,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'ana' },
    });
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
  const departure = async () =>
    (await vi.importActual<typeof TabAccount>('./tab-account.ts')).lastDeparture();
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
      browser.phone.setItem(SESSION_KEY, savedSession());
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
        await expect(departure()).resolves.toBeUndefined();
        expect(browser.phone.getItem(SESSION_KEY)).toContain(session.access_token);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('HU-CUE-004 · vencida y rechazada, se borra y la pestaña recuerda solo que venció', async () => {
    browser.phone.setItem(
      SESSION_KEY,
      JSON.stringify({ ...session, expires_at: 1, user: { id: 'ana' } }),
    );
    request.mockResolvedValue(
      Response.json({ error_code: 'refresh_token_not_found', msg: 'x' }, { status: 400 }),
    );
    await expect((await load()).readAccessToken()).resolves.toBeUndefined();
    expect(browser.phone.getItem(SESSION_KEY)).toBeNull();
    // Sigue ahí al recargar, sin nada de la cuenta.
    expect(browser.tab.getItem('katinails.departure')).toBe('expired');
  });

  describe('HU-CUE-020 · Al vencer la sesión no queda el nombre de Google', () => {
    const KEY = 'katinails.onboarding';
    beforeEach(() => {
      browser.phone.setItem(KEY, JSON.stringify({ accountId: 'ana', lastNames: 'Pérez' }));
    });

    it('HU-CUE-020 · si el servidor no la renueva', async () => {
      const expired = { ...session, expires_at: 1, user: { id: 'ana' } };
      browser.phone.setItem(SESSION_KEY, JSON.stringify(expired));
      request.mockResolvedValue(
        Response.json({ error_code: 'refresh_token_not_found', msg: 'x' }, { status: 400 }),
      );
      await (await load()).readAccessToken();
      expect(browser.phone.getItem(KEY)).toBeNull();
    });

    it('HU-CUE-020 · si la API ya no la acepta', async () => {
      browser.phone.setItem(SESSION_KEY, savedSession());
      const { forgetSession } = await load();
      forgetSession('otro');
      expect(browser.phone.getItem(KEY)).not.toBeNull();
      forgetSession(session.access_token);
      expect(browser.phone.getItem(KEY)).toBeNull();
    });

    it('HU-CUE-020 · si la cuenta se quedó sin rol', async () => {
      const access_token = `cabecera.${btoa(JSON.stringify({ sub: 'ana' }))}.firma`;
      browser.phone.setItem(
        SESSION_KEY,
        JSON.stringify({ ...JSON.parse(savedSession()), access_token }),
      );
      request.mockResolvedValue(new Response(null, { status: 204 }));
      await expect((await load()).readAccountNotice()).resolves.toMatchObject({
        kind: 'role_missing',
      });
      expect(browser.phone.getItem(SESSION_KEY)).toBeNull();
      expect(browser.phone.getItem(KEY)).toBeNull();
    });
  });

  describe('HU-CUE-008 · La base no acepta un token que aquí parece vigente', () => {
    const expired = () => Response.json({ message: 'JWT expired' }, { status: 401 });
    const rows = [{ document: 'terms' }];
    /** Token de cada lectura de los documentos. */
    const readings = () =>
      asked()
        .filter(([path]) => path?.startsWith('/rest/v1/my_pending_legal_documents'))
        .map(([, authorization]) => authorization);

    beforeEach(() => {
      browser.phone.setItem(SESSION_KEY, savedSession());
    });

    it('HU-CUE-008 · renueva la sesión y lee otra vez', async () => {
      request
        .mockResolvedValueOnce(expired())
        .mockResolvedValueOnce(Response.json(tokenAnswer))
        .mockResolvedValueOnce(Response.json(rows));
      await expect((await load()).readPendingLegalDocuments()).resolves.toEqual(rows);
      expect(readings()).toEqual([`Bearer ${session.access_token}`, `Bearer ${NEW_TOKEN}`]);
    });

    it('HU-CUE-008 · renueva una sola vez', async () => {
      request.mockImplementation((url) =>
        Promise.resolve(
          (url as string).includes('/token') ? Response.json(tokenAnswer) : expired(),
        ),
      );
      await expect((await load()).readPendingLegalDocuments()).rejects.toThrow('JWT expired');
      expect(request).toHaveBeenCalledTimes(3);
    });

    it('HU-CUE-008 · si no se renueva, falla y olvida la sesión para pedir entrar', async () => {
      request
        .mockResolvedValueOnce(expired())
        .mockResolvedValue(
          Response.json({ error_code: 'refresh_token_not_found', msg: 'x' }, { status: 400 }),
        );
      await expect((await load()).readPendingLegalDocuments()).rejects.toThrow('JWT expired');
      expect(readings()).toHaveLength(1);
      expect(browser.phone.getItem(SESSION_KEY)).toBeNull();
      await expect(departure()).resolves.toBe('expired');
    });
  });

  describe('HU-CUE-004 · Al guardar una sesión nueva', () => {
    const newSession = {
      access_token: tokenFor('bea'),
      refresh_token: 'de Bea',
      expires_in: 3600,
      expires_at: 0,
      token_type: 'bearer' as const,
    };
    const open = async (keep: boolean, isLatest = () => true) =>
      (await load()).openSession(newSession, keep, isLatest);
    /** Tokens con los que se pidió cerrar una sesión. */
    const revoked = () =>
      asked()
        .filter(([path]) => path === '/auth/v1/logout?scope=local')
        .map(([, authorization]) => authorization);

    beforeEach(() => {
      browser.phone.setItem(SESSION_KEY, savedSession());
      request.mockImplementation((url) =>
        Promise.resolve(
          (url as string).endsWith('/user')
            ? Response.json({ id: 'bea' })
            : new Response(null, { status: 204 }),
        ),
      );
    });

    it.each([true, false])(
      'HU-CUE-004 · la de antes se cierra en el servidor (mantener: %s)',
      async (keep) => {
        await expect(open(keep)).resolves.toBe('opened');
        await vi.waitFor(() => {
          expect(revoked()).toEqual([`Bearer ${tokenFor('ana')}`]);
        });
        const place = keep ? browser.phone : browser.tab;
        expect(place.getItem(SESSION_KEY)).toContain(tokenFor('bea'));
      },
    );

    it.each([
      ['antes de comprobarla', () => false],
      ['mientras se comprobaba', vi.fn(() => false).mockReturnValueOnce(true)],
    ])(
      'HU-CUE-004 · si ya empezó otro envío %s, no se guarda y se cierra',
      async (_when, isLatest) => {
        await expect(open(true, isLatest)).resolves.toBe('superseded');
        await vi.waitFor(() => {
          expect(revoked()).toEqual([`Bearer ${tokenFor('bea')}`]);
        });
        expect(browser.phone.getItem(SESSION_KEY)).toContain(tokenFor('ana'));
      },
    );

    it('HU-CUE-004 · no espera al servidor ni muestra su falla', async () => {
      request.mockImplementation((url) =>
        (url as string).endsWith('/user')
          ? Promise.resolve(Response.json({ id: 'bea' }))
          : Promise.reject(new TypeError('sin red')),
      );
      await expect(open(true)).resolves.toBe('opened');
    });

    it('HU-CUE-004 · ya no hay nada que decir de la anterior', async () => {
      (await load()).forgetSession(tokenFor('ana'));
      await expect(departure()).resolves.toBe('expired');
      await open(false);
      await expect(departure()).resolves.toBeUndefined();
    });

    it('HU-CUE-004 · si la nueva no se pudo guardar, la de antes sigue', async () => {
      vi.spyOn(browser.phone, 'setItem').mockImplementation(() => {
        throw new Error('lleno');
      });
      await expect(open(true)).resolves.toBe('failed');
      expect(browser.phone.getItem(SESSION_KEY)).toContain(tokenFor('ana'));
      expect(revoked()).toEqual([]);
    });
  });
});
