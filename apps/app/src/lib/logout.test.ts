import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readDraft, saveDraft } from './draft.ts';
import { logOut } from './logout.ts';
import { pendingOnboarding, startOnboarding } from './onboarding.ts';
import { queryClient } from './query-client.ts';
import { readStoredSession, SESSION_KEY } from './session-key.ts';
import { startAttempt } from './sign-in-attempt.ts';
import { lastDeparture, rememberDeparture, syncTabAccount, tabAccount } from './tab-account.ts';
import { openBrowser, sessionOf, tokenFor } from './testing-browser.ts';

const revokeSession = vi.hoisted(() => vi.fn<(session: object) => Promise<void>>());
vi.mock('./session.ts', () => ({ revokeSession }));
const closeAccount = vi.hoisted(() => vi.fn<(accountId?: string) => Promise<void>>());
vi.mock('../i18n/index.ts', () => ({ localePreference: { closeAccount } }));

describe('HU-CUE-004 · Qué se borra del teléfono', () => {
  let browser: ReturnType<typeof openBrowser>;
  const postMessage = vi.fn<(message: unknown) => void>();

  beforeEach(() => {
    browser = openBrowser();
    vi.stubGlobal(
      'BroadcastChannel',
      vi.fn(function () {
        return { postMessage, close: vi.fn() };
      }),
    );
    browser.phone.setItem(SESSION_KEY, sessionOf('ana'));
    browser.phone.setItem('katinails.locale', 'en');
    syncTabAccount();
    queryClient.setQueryData(['private'], 'de Ana');
    saveDraft('email-code', '482913', 'ana', 10);
    revokeSession.mockResolvedValue();
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
    rememberDeparture(undefined);
  });

  it('HU-CUE-004 · se van la sesión, lo consultado y los borradores; queda el idioma elegido', () => {
    logOut();
    // Todo en el mismo instante: nada espera al servidor.
    expect(readStoredSession()).toBeNull();
    expect(browser.phone.getItem(SESSION_KEY)).toBeNull();
    expect(queryClient.getQueryData(['private'])).toBeUndefined();
    expect(readDraft('email-code', 'ana')).toBeUndefined();
    expect(browser.phone.getItem('katinails.draft')).toBeNull();
    expect(tabAccount()).toBeUndefined();
    expect(browser.phone.getItem('katinails.locale')).toBe('en');
    expect(closeAccount).toHaveBeenCalledWith('ana');
  });

  it('HU-CUE-020 · con el primer paso a medias, tampoco queda el nombre', () => {
    startOnboarding({ firstNames: 'Ana', lastNames: 'Pérez', isRestarted: false });
    logOut();
    browser.phone.setItem(SESSION_KEY, sessionOf('ana'));
    expect(pendingOnboarding()).toBeUndefined();
  });

  it('HU-CUE-004 · avisa al servidor con la sesión que había', async () => {
    logOut();
    await vi.waitFor(() => {
      expect(revokeSession).toHaveBeenCalledExactlyOnceWith({ access_token: tokenFor('ana') });
    });
  });

  it('HU-CUE-004 · avisa a las copias de la pestaña solo con el id de la sesión', () => {
    logOut();
    expect(postMessage).toHaveBeenCalledExactlyOnceWith('s-ana');
  });

  it('HU-CUE-004 · sin una sesión que cerrar no avisa', () => {
    browser.phone.removeItem(SESSION_KEY);
    logOut();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('HU-CUE-004 · si el servidor falla, el teléfono queda limpio igual', async () => {
    revokeSession.mockRejectedValue(new Error('sin red'));
    logOut();
    await vi.waitFor(() => {
      expect(revokeSession).toHaveBeenCalledOnce();
    });
    expect(readStoredSession()).toBeNull();
  });

  it('HU-CUE-004 · la sesión que guardó otra persona sigue, y esta pestaña no la toma', () => {
    browser.tab.setItem(SESSION_KEY, sessionOf('ana'));
    browser.phone.setItem(SESSION_KEY, sessionOf('bea'));
    logOut();
    expect(browser.phone.getItem(SESSION_KEY)).toBe(sessionOf('bea'));
    expect(readStoredSession()).toBeNull();
  });

  it('HU-CUE-004 · un inicio de sesión que seguía en curso ya no cuenta', () => {
    const isLatest = startAttempt();
    logOut();
    expect(isLatest()).toBe(false);
  });

  it('HU-CUE-004 · "/login" sabe que la persona salió', () => {
    expect(lastDeparture()).toBeUndefined();
    logOut();
    expect(lastDeparture()).toBe('logged_out');
  });
});
