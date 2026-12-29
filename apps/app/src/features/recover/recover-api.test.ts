import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readDraft, saveDraft } from '../../lib/draft.ts';
import { queryClient } from '../../lib/query-client.ts';
import { readStoredSession, SESSION_KEY } from '../../lib/session-key.ts';
import { startAttempt } from '../../lib/sign-in-attempt.ts';
import {
  lastDeparture,
  rememberDeparture,
  syncTabAccount,
  tabAccount,
} from '../../lib/tab-account.ts';
import { openBrowser, sessionOf, tokenFor } from '../../lib/testing-browser.ts';
import { forgetClosedSession } from './recover-api.ts';

const revokeSession = vi.hoisted(() => vi.fn<(session: object) => Promise<void>>());
vi.mock('../../lib/session.ts', () => ({ revokeSession }));
const closeAccount = vi.hoisted(() => vi.fn<(accountId?: string) => Promise<void>>());
vi.mock('../../i18n/index.ts', () => ({ localePreference: { closeAccount } }));

describe('HU-CUE-006 · Sesión guardada al cambiar la contraseña', () => {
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
    syncTabAccount();
    queryClient.setQueryData(['private'], 'de Ana');
    saveDraft('email-code', '482913', 'ana', 10);
    revokeSession.mockResolvedValue();
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it('HU-CUE-006 · borra lo mismo que "Cerrar sesión", sin decir cómo terminó', () => {
    const isLatest = startAttempt();
    forgetClosedSession();
    expect(readStoredSession()).toBeNull();
    expect(queryClient.getQueryData(['private'])).toBeUndefined();
    expect(readDraft('email-code', 'ana')).toBeUndefined();
    expect(tabAccount()).toBeUndefined();
    expect(postMessage).toHaveBeenCalledExactlyOnceWith('s-ana');
    expect(closeAccount).toHaveBeenCalledExactlyOnceWith('ana');
    expect(lastDeparture()).toBeUndefined();
    // El cambio de contraseña sigue su curso.
    expect(isLatest()).toBe(true);
  });

  it('HU-CUE-006 · la cierra en el servidor, y si no se puede termina igual', async () => {
    revokeSession.mockRejectedValue(new Error('sin red'));
    forgetClosedSession();
    await vi.waitFor(() => {
      expect(revokeSession).toHaveBeenCalledExactlyOnceWith({ access_token: tokenFor('ana') });
    });
  });

  it('HU-CUE-006 · si ya había vencido, olvida la cuenta y el aviso, y deja lo escrito', () => {
    browser.phone.removeItem(SESSION_KEY);
    rememberDeparture('expired');
    forgetClosedSession();
    expect(tabAccount()).toBeUndefined();
    expect(closeAccount).toHaveBeenCalledExactlyOnceWith('ana');
    expect(lastDeparture()).toBeUndefined();
    expect(readDraft('email-code', 'ana')).toBe('482913');
    expect(revokeSession).not.toHaveBeenCalled();
  });

  it('HU-CUE-006 · sin ninguna cuenta no cierra nada', () => {
    browser.phone.removeItem(SESSION_KEY);
    syncTabAccount();
    forgetClosedSession();
    expect(closeAccount).not.toHaveBeenCalled();
  });
});
