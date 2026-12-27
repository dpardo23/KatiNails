import type { Locale } from '@katinails/domain';
import { vi } from 'vitest';
import { LocalePreference, type SaveResult } from './locale-preference.ts';

export const PHONE = 'katinails.locale';
export const ACCOUNT = 'katinails.account-locale';

export const FAILED: SaveResult = {
  kind: 'unsaved',
  isFinal: false,
  problem: { kind: 'failed', requestId: 'abc' },
};
/** Un teléfono con su almacenamiento, su sesión y una cuenta simulada. */
export function setUp() {
  const stored = new Map<string, string>();
  const state = {
    accountId: 'lucia' as string | undefined,
    browserLanguage: 'es-BO',
    isOnline: true,
    shown: undefined as Locale | undefined,
    canDownload: true,
  };
  const read = vi.fn<() => Promise<Locale | undefined>>().mockResolvedValue(undefined);
  const save = vi
    .fn<(accountId: string, locale: Locale, key: string) => Promise<SaveResult>>()
    .mockResolvedValue({ kind: 'saved' });
  const show = vi.fn((locale: Locale) => {
    if (state.canDownload) state.shown = locale;
    return Promise.resolve(state.canDownload);
  });
  let turn: Promise<unknown> = Promise.resolve();
  const open = () =>
    new LocalePreference({
      storage: () => ({
        getItem: (key) => stored.get(key) ?? null,
        setItem: (key, value) => stored.set(key, value),
        removeItem: (key) => stored.delete(key),
      }),
      accountId: () => state.accountId,
      browserLanguage: () => state.browserLanguage,
      isOnline: () => state.isOnline,
      show,
      read,
      save,
      giveUp: () => new Promise((resolve) => setTimeout(resolve, 20)),
      inTurn: (task) => {
        turn = turn.then(task);
        return turn as Promise<void>;
      },
    });
  const entry = () => JSON.parse(stored.get(ACCOUNT) ?? 'null') as Record<string, string> | null;
  const keep = (value: object) => stored.set(ACCOUNT, JSON.stringify(value));
  return { stored, state, show, read, save, open, entry, keep, preference: open() };
}

export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
