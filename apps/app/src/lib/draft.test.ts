import { VERIFICATION_CODE_LIFETIME_MINUTES } from '@katinails/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  discardDraft,
  discardDraftOfOthers,
  discardExpiredDraft,
  readDraft,
  saveDraft,
} from './draft.ts';
import { openBrowser } from './testing-browser.ts';

const KEY = 'katinails.draft';
const LIFETIME = VERIFICATION_CODE_LIFETIME_MINUTES;

describe('HU-CUE-004 · Borrador de lo que se estaba haciendo', () => {
  let phone: ReturnType<typeof openBrowser>['phone'];

  beforeEach(() => {
    vi.useFakeTimers();
    ({ phone } = openBrowser());
    saveDraft('email-code', '482913', 'ana', LIFETIME);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('HU-CUE-004 · la misma cuenta lo encuentra al volver', () => {
    discardDraftOfOthers('ana');
    expect(readDraft('email-code', 'ana')).toBe('482913');
  });

  it.each(['bea', undefined])(
    'HU-CUE-004 · El borrador no pasa a otra cuenta: entra %s y se descarta',
    (account) => {
      expect(readDraft('email-code', account)).toBeUndefined();
      discardDraftOfOthers(account);
      expect(phone.getItem(KEY)).toBeNull();
      expect(readDraft('email-code', 'ana')).toBeUndefined();
    },
  );

  it('HU-CUE-004 · guarda solo lo escrito, de quién es y hasta cuándo sirve', () => {
    expect(JSON.parse(phone.getItem(KEY) ?? '')).toEqual({
      name: 'email-code',
      value: '482913',
      accountId: 'ana',
      expiresAt: Date.now() + LIFETIME * 60_000,
    });
  });

  it('HU-CUE-004 · se borra solo cuando ya no sirve', () => {
    vi.advanceTimersByTime(LIFETIME * 60_000 - 1);
    expect(phone.getItem(KEY)).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(phone.getItem(KEY)).toBeNull();
  });

  it('HU-CUE-004 · si venció con la app cerrada, no se usa y se borra al abrir', () => {
    vi.setSystemTime(Date.now() + LIFETIME * 60_000);
    expect(readDraft('email-code', 'ana')).toBeUndefined();
    discardExpiredDraft();
    expect(phone.getItem(KEY)).toBeNull();
  });

  it('HU-CUE-004 · un formulario no lee ni borra el borrador de otro', () => {
    expect(readDraft('review', 'ana')).toBeUndefined();
    discardDraft('review');
    expect(readDraft('email-code', 'ana')).toBe('482913');
    discardDraft('email-code');
    expect(phone.getItem(KEY)).toBeNull();
  });

  it('HU-CUE-004 · sin saber de quién es, no se guarda', () => {
    discardDraft();
    saveDraft('email-code', '482913', undefined, LIFETIME);
    expect(phone.getItem(KEY)).toBeNull();
  });

  it('HU-CUE-004 · un borrador ilegible no detiene la pantalla', () => {
    phone.setItem(KEY, '{');
    expect(readDraft('email-code', 'ana')).toBeUndefined();
  });

  it('HU-CUE-004 · con el almacenamiento bloqueado no falla', () => {
    vi.stubGlobal('localStorage', undefined);
    saveDraft('email-code', '482913', 'ana', LIFETIME);
    discardDraft();
    expect(readDraft('email-code', 'ana')).toBeUndefined();
  });
});
