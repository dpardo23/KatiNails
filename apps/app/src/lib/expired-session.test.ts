import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { discardDraftOfOthers, readDraft, saveDraft } from './draft.ts';
import {
  giveUpSignIn,
  isAskingToSignIn,
  resumeAfterSignIn,
  signInAgain,
  subscribeToExpiry,
  watchSignInElsewhere,
} from './expired-session.ts';
import { takeLoginEmail } from './login-email.ts';
import { SESSION_KEY, sessionStore } from './session-key.ts';
import { syncTabAccount, tabAccount } from './tab-account.ts';
import { openBrowser, sessionOf } from './testing-browser.ts';

describe('HU-CUE-004 · Entrar de nuevo con la sesión vencida', () => {
  const reload = vi.fn();
  const listener = vi.fn();
  /** Lo que hace el inicio de sesión del diálogo. */
  const enter = (account: string) => {
    sessionStore().start(SESSION_KEY, sessionOf(account), false);
    syncTabAccount();
    discardDraftOfOthers(tabAccount());
    resumeAfterSignIn();
  };

  beforeEach(() => {
    vi.stubGlobal('location', { reload });
    vi.stubGlobal('document', { documentElement: { style: {} } });
    openBrowser();
    sessionStore().start(SESSION_KEY, sessionOf('ana'), false);
    syncTabAccount();
    sessionStore().removeItem(SESSION_KEY);
    saveDraft('email-code', '482913', tabAccount(), 10);
  });
  afterEach(() => {
    giveUpSignIn();
    takeLoginEmail();
    reload.mockReset();
    listener.mockReset();
    vi.unstubAllGlobals();
  });

  it('HU-CUE-004 · abre el diálogo y sigue cuando entra la misma cuenta', async () => {
    const stop = subscribeToExpiry(listener);
    const answer = signInAgain('ana@correo.com');
    expect(isAskingToSignIn()).toBe(true);
    expect(takeLoginEmail()).toBe('ana@correo.com');
    enter('ana');
    await expect(answer).resolves.toBe(true);
    expect(isAskingToSignIn()).toBe(false);
    expect(readDraft('email-code', 'ana')).toBe('482913');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
    stop();
  });

  it('HU-CUE-004 · El borrador no pasa a otra cuenta', async () => {
    const answer = signInAgain();
    const sent = vi.fn();
    void answer.then((isBack) => {
      if (isBack) sent();
    });
    enter('bea');
    await Promise.resolve();
    expect(sent).not.toHaveBeenCalled();
    expect(localStorage.getItem('katinails.draft')).toBeNull();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('HU-CUE-004 · al cerrar sin entrar no se envía, y lo escrito queda guardado', async () => {
    const answer = signInAgain('ana@correo.com');
    takeLoginEmail();
    giveUpSignIn();
    await expect(answer).resolves.toBe(false);
    expect(readDraft('email-code', 'ana')).toBe('482913');
    // "/login" también lo encuentra escrito.
    expect(takeLoginEmail()).toBe('ana@correo.com');
  });

  it('HU-CUE-004 · dos pedidos a la vez abren un solo diálogo', () => {
    expect(signInAgain()).toBe(signInAgain());
  });

  it('HU-CUE-004 · si la misma cuenta ya tiene otra sesión, sigue sin preguntar', async () => {
    sessionStore().start(SESSION_KEY, sessionOf('ana'), true);
    await expect(signInAgain()).resolves.toBe(true);
    expect(isAskingToSignIn()).toBe(false);
  });

  describe('HU-CUE-004 · Otra pestaña entra con el diálogo abierto', () => {
    const page = new EventTarget();
    const onBack = vi.fn();
    let stop: () => void;
    const enterElsewhere = (session: string | null, key = SESSION_KEY) => {
      if (session !== null) localStorage.setItem(key, session);
      page.dispatchEvent(Object.assign(new Event('storage'), { key, newValue: session }));
    };

    beforeEach(() => {
      vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
      vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
      void signInAgain('ana@correo.com');
      stop = watchSignInElsewhere(onBack);
    });
    afterEach(() => {
      stop();
      onBack.mockReset();
    });

    it('HU-CUE-004 · con la misma cuenta, esta toma la sesión y sigue', () => {
      enterElsewhere(sessionOf('ana'));
      expect(onBack).toHaveBeenCalledOnce();
      expect(sessionStore().getItem(SESSION_KEY)).toBe(sessionOf('ana'));
      expect(reload).not.toHaveBeenCalled();
    });

    it.each([
      ['otra cuenta', sessionOf('bea')],
      ['una sesión sin cuenta', '{}'],
    ])('HU-CUE-004 · con %s, empieza de nuevo sin tomar esa sesión', (_case, session) => {
      enterElsewhere(session);
      expect(reload).toHaveBeenCalledOnce();
      expect(onBack).not.toHaveBeenCalled();
      expect(sessionStore().getItem(SESSION_KEY)).toBeNull();
      expect(localStorage.getItem('katinails.draft')).toBeNull();
    });

    it.each([
      ['se cierra una sesión', null, SESSION_KEY],
      ['cambia otro dato', 'en', 'katinails.locale'],
    ])('HU-CUE-004 · si %s, el diálogo sigue', (_case, value, key) => {
      enterElsewhere(value, key);
      expect(reload).not.toHaveBeenCalled();
      expect(onBack).not.toHaveBeenCalled();
      expect(isAskingToSignIn()).toBe(true);
    });
  });

  it('HU-CUE-004 · si la pestaña ya es de otra cuenta, empieza de nuevo', () => {
    sessionStore().start(SESSION_KEY, sessionOf('bea'), true);
    void signInAgain();
    expect(isAskingToSignIn()).toBe(false);
    expect(localStorage.getItem('katinails.draft')).toBeNull();
    expect(reload).toHaveBeenCalledOnce();
  });
});
