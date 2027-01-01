import { QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startOnboarding } from './onboarding.ts';
import { queryClient } from './query-client.ts';
import { SESSION_KEY, sessionStore } from './session-key.ts';
import { syncTabAccount, tabAccount, watchTabAccount } from './tab-account.ts';
import { openBrowser, sessionOf } from './testing-browser.ts';

const PRIVATE = ['private'];

describe('HU-CUE-004 · Cuenta de la pestaña', () => {
  let browser: ReturnType<typeof openBrowser>;
  const page = new EventTarget();
  const root = { style: { visibility: '' } };
  const reload = vi.fn();
  const pageShow = (persisted: boolean) =>
    page.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
  const channel = new EventTarget();
  /** Otra pestaña cerró esa sesión. */
  const closeElsewhere = (sessionId: string) =>
    channel.dispatchEvent(Object.assign(new Event('message'), { data: sessionId }));
  /** Otra pestaña cambia la sesión que dura. */
  const changeElsewhere = (session: string | null, key: string | null = SESSION_KEY) => {
    if (session === null) browser.phone.removeItem(SESSION_KEY);
    else browser.phone.setItem(SESSION_KEY, session);
    page.dispatchEvent(Object.assign(new Event('storage'), { key }));
  };

  beforeAll(() => {
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal(
      'BroadcastChannel',
      vi.fn(function () {
        return channel;
      }),
    );
    openBrowser();
    watchTabAccount();
  });

  beforeEach(() => {
    vi.stubGlobal('location', { reload });
    vi.stubGlobal('document', { documentElement: root });
    browser = openBrowser();
    browser.phone.setItem(SESSION_KEY, sessionOf('ana'));
    syncTabAccount();
    queryClient.setQueryData(PRIVATE, 'de Ana');
  });
  afterEach(() => {
    reload.mockReset();
    root.style.visibility = '';
    queryClient.clear();
    vi.unstubAllGlobals();
  });

  it.each([
    ['entra otra cuenta', sessionOf('bea'), SESSION_KEY],
    ['se cierra la sesión', null, SESSION_KEY],
    ['se borra todo lo guardado', null, null],
  ])('HU-CUE-004 · en otra pestaña %s: no queda nada y recarga', (_case, session, key) => {
    changeElsewhere(session, key);
    expect(queryClient.getQueryData(PRIVATE)).toBeUndefined();
    expect(root.style.visibility).toBe('hidden');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('HU-CUE-004 · si solo se renovó la sesión, sigue igual', () => {
    changeElsewhere(sessionOf('ana'));
    expect(queryClient.getQueryData(PRIVATE)).toBe('de Ana');
    expect(reload).not.toHaveBeenCalled();
  });

  it('HU-CUE-004 · con la sesión vencida aquí, lo que pasa en otra pestaña no recarga', () => {
    sessionStore().removeItem(SESSION_KEY);
    changeElsewhere(sessionOf('bea'));
    expect(reload).not.toHaveBeenCalled();
    // Sigue siendo de Ana lo que está escrito en la pantalla.
    expect(tabAccount()).toBe('ana');
  });

  it('HU-CUE-004 · una visita no pierde lo que escribe si alguien entra en otra pestaña', () => {
    browser.phone.removeItem(SESSION_KEY);
    syncTabAccount();
    changeElsewhere(sessionOf('bea'));
    expect(reload).not.toHaveBeenCalled();
    expect(tabAccount()).toBe('bea');
  });

  describe('HU-CUE-004 · Copia de la pestaña, con la misma sesión', () => {
    beforeEach(() => {
      browser.phone.removeItem(SESSION_KEY);
      browser.tab.setItem(SESSION_KEY, sessionOf('ana'));
    });

    it('HU-CUE-004 · si se cerró en la otra, aquí también se borra y empieza de nuevo', () => {
      closeElsewhere('s-ana');
      expect(browser.tab.getItem(SESSION_KEY)).toBeNull();
      expect(queryClient.getQueryData(PRIVATE)).toBeUndefined();
      expect(reload).toHaveBeenCalledOnce();
    });

    it('HU-CUE-004 · si se cerró otra sesión, sigue igual', () => {
      closeElsewhere('s-bea');
      expect(browser.tab.getItem(SESSION_KEY)).toBe(sessionOf('ana'));
      expect(reload).not.toHaveBeenCalled();
    });
  });

  describe('HU-CUE-020 · El nombre de quien no terminó el primer paso', () => {
    const KEY = 'katinails.onboarding';
    const NAMES = { firstNames: 'Ana', lastNames: 'Pérez', isRestarted: false };
    /** Arranca la app otra vez: no recuerda de quién era la pestaña. */
    const restart = async () => {
      vi.resetModules();
      (await import('./tab-account.ts')).syncTabAccount();
    };

    it.each([
      ['la sesión que dura', 'phone'],
      ['la sesión de una copia de la pestaña', 'tab'],
    ] as const)('HU-CUE-020 · al recargar sin %s, no queda', async (_case, place) => {
      browser.phone.removeItem(SESSION_KEY);
      browser[place].setItem(SESSION_KEY, sessionOf('ana'));
      startOnboarding(NAMES);
      await restart();
      expect(browser[place].getItem(KEY)).toContain('Pérez');
      browser[place].removeItem(SESSION_KEY);
      await restart();
      expect(browser[place].getItem(KEY)).toBeNull();
    });

    it.each(['bea', 'ana'])(
      'HU-CUE-020 · al cerrar la sesión de %s en su pestaña, sigue lo de Ana en las demás',
      (account) => {
        startOnboarding(NAMES);
        browser.tab.setItem(SESSION_KEY, sessionOf(account));
        browser.tab.setItem(KEY, JSON.stringify({ ...NAMES, accountId: account }));
        syncTabAccount();
        expect(browser.tab.getItem(KEY)).not.toBeNull();
        sessionStore().removeItem(SESSION_KEY);
        syncTabAccount();
        expect(browser.tab.getItem(KEY)).toBeNull();
        expect(browser.phone.getItem(KEY)).toContain('Pérez');
      },
    );

    it('HU-CUE-020 · con el almacenamiento bloqueado, la app arranca igual', () => {
      vi.stubGlobal('sessionStorage', undefined);
      expect(syncTabAccount).not.toThrow();
    });
  });

  describe('HU-CUE-004 · Atrás desde la caché del navegador', () => {
    it('HU-CUE-004 · la foto que guarda el navegador no muestra nada', () => {
      page.dispatchEvent(new Event('pagehide'));
      expect(root.style.visibility).toBe('hidden');
    });

    it('HU-CUE-004 · con la misma sesión vuelve a verse', () => {
      page.dispatchEvent(new Event('pagehide'));
      pageShow(true);
      expect(root.style.visibility).toBe('');
      expect(reload).not.toHaveBeenCalled();
    });

    it('HU-CUE-004 · sin sesión recarga sin mostrarse', () => {
      page.dispatchEvent(new Event('pagehide'));
      sessionStore().removeItem(SESSION_KEY);
      pageShow(true);
      expect(root.style.visibility).toBe('hidden');
      expect(reload).toHaveBeenCalledOnce();
    });

    it('HU-CUE-004 · al abrir la página no hace nada', () => {
      sessionStore().removeItem(SESSION_KEY);
      pageShow(false);
      expect(reload).not.toHaveBeenCalled();
    });
  });

  it('HU-CUE-004 · al quedar sin cuenta, lo que está a la vista se vuelve a consultar', async () => {
    const read = vi.fn(() => Promise.resolve(tabAccount() ?? 'nadie'));
    const observer = new QueryObserver(queryClient, { queryKey: ['notice'], queryFn: read });
    const stop = observer.subscribe(() => undefined);
    await vi.waitFor(() => {
      expect(observer.getCurrentResult().data).toBe('ana');
    });
    sessionStore().removeItem(SESSION_KEY);
    syncTabAccount();
    expect(observer.getCurrentResult().data).toBeUndefined();
    await vi.waitFor(() => {
      expect(observer.getCurrentResult().data).toBe('nadie');
    });
    stop();
  });
});
