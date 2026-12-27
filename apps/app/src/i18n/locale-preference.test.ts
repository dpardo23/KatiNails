import type { Locale } from '@katinails/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalePreference, type SaveResult } from './locale-preference.ts';

const PHONE = 'katinails.locale';
const ACCOUNT = 'katinails.account-locale';

const FAILED: SaveResult = {
  kind: 'unsaved',
  isFinal: false,
  problem: { kind: 'failed', requestId: 'abc' },
};
const LIMITED: SaveResult = {
  kind: 'unsaved',
  isFinal: true,
  problem: { kind: 'rate_limited', seconds: 60 },
};

/** Un teléfono con su almacenamiento, su sesión y una cuenta simulada. */
function setUp() {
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
      show: (locale) => {
        if (state.canDownload) state.shown = locale;
        return Promise.resolve(state.canDownload);
      },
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
  return { stored, state, read, save, open, entry, keep, preference: open() };
}

let phone: ReturnType<typeof setUp>;
beforeEach(() => {
  phone = setUp();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const pause = () => new Promise((resolve) => setTimeout(resolve, 30));

describe('HU-GEN-007 · Sin sesión', () => {
  beforeEach(() => {
    phone.state.accountId = undefined;
  });

  it('HU-GEN-007 · manda la elección del teléfono y después el navegador', async () => {
    phone.state.browserLanguage = 'pt-BR';
    await phone.preference.start();
    expect(phone.state.shown).toBe('pt');
    expect(phone.stored.size).toBe(0);
    await phone.preference.choose('en');
    await phone.open().start();
    expect(phone.state.shown).toBe('en');
    expect(phone.entry()).toBeNull();
    expect(phone.read).not.toHaveBeenCalled();
    expect(phone.save).not.toHaveBeenCalled();
  });

  it('HU-GEN-007 · sin poder descargar los textos no guarda nada', async () => {
    phone.state.canDownload = false;
    await phone.preference.choose('en');
    expect(phone.stored.size).toBe(0);
  });

  it('HU-GEN-007 · con el almacenamiento bloqueado el idioma cambia igual', async () => {
    vi.spyOn(phone.stored, 'get').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(phone.stored, 'set').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    await phone.preference.start();
    await phone.preference.choose('pt');
    expect(phone.state.shown).toBe('pt');
  });
});

describe('HU-GEN-007 · Al abrir con sesión', () => {
  it('HU-GEN-007 · manda la cuenta y no toca la elección del teléfono', async () => {
    phone.stored.set(PHONE, 'en');
    phone.read.mockResolvedValue('pt');
    await phone.preference.start();
    expect(phone.state.shown).toBe('pt');
    expect(phone.entry()).toEqual({ accountId: 'lucia', locale: 'pt' });
    expect(phone.stored.get(PHONE)).toBe('en');
  });

  it('HU-GEN-007 · pinta con lo guardado y después se pone al día', async () => {
    phone.keep({ accountId: 'lucia', locale: 'en' });
    phone.read.mockResolvedValue('pt');
    await phone.preference.start();
    expect(phone.state.shown).toBe('en');
    await settle();
    expect(phone.state.shown).toBe('pt');
    expect(phone.entry()?.['locale']).toBe('pt');
  });

  it.each([
    ['otra cuenta', JSON.stringify({ accountId: 'ana', locale: 'en' })],
    ['un idioma que no existe', JSON.stringify({ accountId: 'lucia', locale: 'fr' })],
    ['algo ilegible', '{'],
    ['otra cosa', 'null'],
  ])('HU-GEN-007 · ignora lo guardado si es de %s', async (_case, text) => {
    phone.stored.set(ACCOUNT, text);
    await phone.preference.start();
    expect(phone.state.shown).toBe('es');
  });

  it('HU-GEN-007 · si no se pudo leer la cuenta, sigue el orden sin sesión', async () => {
    phone.stored.set(PHONE, 'en');
    await phone.preference.start();
    expect(phone.state.shown).toBe('en');
    expect(phone.entry()).toBeNull();
  });

  it('HU-GEN-007 · una lectura lenta no detiene la app y cambia el idioma al llegar', async () => {
    let answer: (locale: Locale) => void = () => undefined;
    phone.read.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await phone.preference.start();
    expect(phone.state.shown).toBe('es');
    answer('pt');
    await settle();
    expect(phone.state.shown).toBe('pt');
  });

  it('HU-GEN-007 · una lectura tardía no pisa lo elegido, aunque ya se guardó', async () => {
    let answer: (locale: Locale) => void = () => undefined;
    phone.read.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await phone.preference.start();
    await phone.preference.choose('en');
    expect(phone.entry()).toEqual({ accountId: 'lucia', locale: 'en' });
    answer('pt');
    await settle();
    expect(phone.state.shown).toBe('en');
    expect(phone.entry()).toEqual({ accountId: 'lucia', locale: 'en' });
  });

  it('HU-GEN-007 · una lectura de la cuenta anterior no cuenta para la nueva', async () => {
    let answer: (locale: Locale) => void = () => undefined;
    phone.read.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await phone.preference.start();
    phone.state.accountId = 'ana';
    answer('pt');
    await settle();
    expect(phone.state.shown).toBe('es');
    expect(phone.entry()).toBeNull();
  });

  it('HU-GEN-007 · lo que faltaba guardar se pinta y se envía con la misma llave', async () => {
    phone.keep({ accountId: 'lucia', locale: 'en', pendingKey: 'k1' });
    await phone.preference.start();
    expect(phone.state.shown).toBe('en');
    await settle();
    expect(phone.save.mock.calls).toEqual([['lucia', 'en', 'k1']]);
    expect(phone.read).not.toHaveBeenCalled();
    expect(phone.entry()).toEqual({ accountId: 'lucia', locale: 'en' });
  });
});

describe('HU-GEN-007 · Elegir con sesión', () => {
  const keys = () => phone.save.mock.calls.map(([, , key]) => key);

  it('HU-GEN-007 · guarda en la cuenta y no en el teléfono', async () => {
    await phone.preference.choose('en');
    expect(phone.save).toHaveBeenCalledExactlyOnceWith('lucia', 'en', expect.any(String));
    expect(phone.entry()).toEqual({ accountId: 'lucia', locale: 'en' });
    expect(phone.stored.has(PHONE)).toBe(false);
  });

  it('HU-GEN-007 · después de una falla repite la llave; al guardar quita el aviso', async () => {
    phone.save.mockResolvedValueOnce(FAILED);
    const listener = vi.fn();
    phone.preference.subscribe(listener);
    await phone.preference.choose('en');
    expect(phone.preference.problem()).toMatchObject({ kind: 'failed', requestId: 'abc' });
    await phone.preference.save();
    expect(keys()[1]).toBe(keys()[0]);
    expect(phone.preference.problem()).toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('HU-GEN-007 · un rechazo definitivo estrena llave y el idioma sigue pendiente', async () => {
    phone.save.mockResolvedValueOnce(LIMITED);
    await phone.preference.choose('en');
    expect(phone.preference.problem()).toMatchObject({ kind: 'rate_limited', seconds: 60 });
    expect(phone.entry()).toMatchObject({ locale: 'en' });
    await phone.preference.save();
    expect(keys()).toHaveLength(2);
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  it('HU-GEN-007 · elegir otra vez lo pendiente repite la llave; otro idioma la estrena', async () => {
    phone.save.mockResolvedValue(FAILED);
    await phone.preference.choose('en');
    await phone.preference.choose('en');
    await phone.preference.choose('pt');
    expect(keys()[1]).toBe(keys()[0]);
    expect(keys()[2]).not.toBe(keys()[0]);
  });

  it('HU-GEN-007 · dos elecciones seguidas se guardan en orden y gana la última', async () => {
    let answer: (result: SaveResult) => void = () => undefined;
    phone.save.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const first = phone.preference.choose('en');
    await settle();
    const second = phone.preference.choose('pt');
    await settle();
    expect(phone.save).toHaveBeenCalledTimes(1);
    // Lo que pase con la primera ya no importa.
    answer(FAILED);
    await Promise.all([first, second]);
    expect(phone.save.mock.calls.map(([, locale]) => locale)).toEqual(['en', 'pt']);
    expect(phone.entry()).toEqual({ accountId: 'lucia', locale: 'pt' });
    expect(phone.preference.problem()).toBeUndefined();
  });

  it('HU-GEN-007 · sin conexión espera, sin aviso, y al volver envía la misma llave', async () => {
    phone.state.isOnline = false;
    await phone.preference.choose('en');
    expect(phone.save).not.toHaveBeenCalled();
    const pending = phone.entry()?.['pendingKey'];
    expect(pending).toBeTruthy();
    phone.state.isOnline = true;
    await phone.preference.sync();
    expect(keys()).toEqual([pending]);
  });

  it('HU-GEN-007 · si la conexión se corta durante el envío no muestra error', async () => {
    phone.save.mockImplementationOnce(() => {
      phone.state.isOnline = false;
      return Promise.resolve(FAILED);
    });
    await phone.preference.choose('en');
    expect(phone.preference.problem()).toBeUndefined();
    phone.state.isOnline = true;
    await phone.preference.sync();
    expect(keys()[1]).toBe(keys()[0]);
  });

  it('HU-GEN-007 · si la sesión ya no existe, la elección es del teléfono', async () => {
    phone.save.mockImplementationOnce(() => {
      phone.state.accountId = undefined;
      return Promise.resolve({ kind: 'signed_out' });
    });
    await phone.preference.choose('en');
    expect(phone.stored).toEqual(new Map([[PHONE, 'en']]));
    expect(phone.preference.problem()).toBeUndefined();
  });
});

describe('HU-GEN-007 · Al registrarse', () => {
  it('HU-GEN-007 · la cuenta nueva queda con el idioma enviado', async () => {
    await phone.preference.startAccount('en', 'en');
    expect(phone.entry()).toEqual({ accountId: 'lucia', locale: 'en' });
    expect(phone.save).not.toHaveBeenCalled();
  });

  it('HU-GEN-007 · si cambió de idioma mientras se creaba, se guarda el nuevo', async () => {
    await phone.preference.startAccount('es', 'pt');
    expect(phone.save).toHaveBeenCalledExactlyOnceWith('lucia', 'pt', expect.any(String));
    expect(phone.entry()).toEqual({ accountId: 'lucia', locale: 'pt' });
  });

  it('HU-GEN-007 · no pisa un guardado que ya está pendiente', async () => {
    phone.keep({ accountId: 'lucia', locale: 'pt', pendingKey: 'k1' });
    await phone.preference.startAccount('es', 'pt');
    expect(phone.entry()).toMatchObject({ pendingKey: 'k1' });
  });

  it('HU-GEN-007 · sin sesión abierta no guarda nada', async () => {
    phone.state.accountId = undefined;
    await phone.preference.startAccount('es', 'pt');
    await pause();
    expect(phone.stored.size).toBe(0);
  });
});
