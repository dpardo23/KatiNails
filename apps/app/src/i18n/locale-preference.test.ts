import type { Locale } from '@katinails/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT, FAILED, PHONE, setUp, settle } from './testing-phone.ts';

let phone: ReturnType<typeof setUp>;
beforeEach(() => {
  phone = setUp();
});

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

  it('HU-GEN-007 · una lectura que empieza con una elección en curso no la pisa', async () => {
    phone.keep({ accountId: 'lucia', locale: 'es' });
    let download: (isShown: boolean) => void = () => undefined;
    phone.show.mockReturnValueOnce(new Promise((resolve) => (download = resolve)));
    const choice = phone.preference.choose('en');
    phone.read.mockResolvedValue('pt');
    await phone.preference.sync();
    expect(phone.show.mock.calls).toEqual([['en']]);
    download(true);
    await choice;
    expect(phone.entry()).toEqual({ accountId: 'lucia', locale: 'en' });
    // Sin elecciones en curso, vuelve a ponerse al día.
    await phone.preference.sync();
    expect(phone.entry()).toEqual({ accountId: 'lucia', locale: 'pt' });
  });

  it('HU-GEN-007 · no borra lo que otra pestaña dejó pendiente mientras se pintaba', async () => {
    phone.keep({ accountId: 'lucia', locale: 'es' });
    phone.read.mockResolvedValue('pt');
    let paint: (isShown: boolean) => void = () => undefined;
    phone.show.mockReturnValueOnce(new Promise((resolve) => (paint = resolve)));
    const reading = phone.preference.sync();
    await settle();
    expect(phone.show).toHaveBeenCalledWith('pt');
    phone.save.mockResolvedValue(FAILED);
    await phone.open().choose('en');
    paint(true);
    await reading;
    expect(phone.entry()).toMatchObject({ locale: 'en', pendingKey: expect.any(String) as string });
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

describe('HU-CUE-003 · Al entrar', () => {
  beforeEach(() => {
    phone.stored.set(PHONE, 'pt');
    phone.state.shown = 'pt';
  });

  it('HU-CUE-003 · manda la cuenta y no la pisa lo elegido en el teléfono', async () => {
    phone.read.mockResolvedValue('es');
    await phone.preference.openAccount();
    expect(phone.state.shown).toBe('es');
    expect(phone.entry()).toEqual({ accountId: 'lucia', locale: 'es' });
    expect(phone.stored.get(PHONE)).toBe('pt');
    expect(phone.save).not.toHaveBeenCalled();
  });

  it('HU-CUE-003 · si no se puede leer, vale lo que el teléfono recuerda de la cuenta', async () => {
    phone.keep({ accountId: 'lucia', locale: 'en' });
    await phone.preference.openAccount();
    expect(phone.state.shown).toBe('en');
  });

  it('HU-CUE-003 · lo que faltaba guardar de la cuenta se ve y se envía', async () => {
    phone.keep({ accountId: 'lucia', locale: 'en', pendingKey: 'k1' });
    await phone.preference.openAccount();
    expect(phone.state.shown).toBe('en');
    expect(phone.save.mock.calls).toEqual([['lucia', 'en', 'k1']]);
  });

  it('HU-CUE-003 · no pisa una elección en curso', async () => {
    phone.keep({ accountId: 'lucia', locale: 'es' });
    let download: (isShown: boolean) => void = () => undefined;
    phone.show.mockReturnValueOnce(new Promise((resolve) => (download = resolve)));
    const choice = phone.preference.choose('en');
    await phone.preference.openAccount();
    expect(phone.show.mock.calls).toEqual([['en']]);
    download(true);
    await choice;
  });
});

describe('HU-CUE-004 · Sin sesión vuelve a mandar el navegador', () => {
  const closed = async (phoneLocale?: string) => {
    const phone = setUp();
    phone.state.browserLanguage = 'en-US';
    phone.keep({ accountId: 'lucia', locale: 'es' });
    if (phoneLocale) phone.stored.set(PHONE, phoneLocale);
    await phone.preference.start();
    expect(phone.state.shown).toBe('es');
    phone.state.accountId = undefined;
    await phone.preference.closeAccount('lucia');
    return phone;
  };

  it('HU-CUE-004 · al cerrar sesión se ve el idioma del navegador', async () => {
    const { state, stored } = await closed();
    expect(state.shown).toBe('en');
    expect(stored.has(ACCOUNT)).toBe(false);
  });

  it('HU-CUE-004 · el idioma elegido en el teléfono se conserva y gana', async () => {
    const { state, stored } = await closed('pt');
    expect(state.shown).toBe('pt');
    expect(stored.get(PHONE)).toBe('pt');
  });

  it('HU-CUE-004 · lo guardado de otra cuenta se queda', async () => {
    const { keep, entry, preference } = setUp();
    keep({ accountId: 'bea', locale: 'pt' });
    await preference.closeAccount('lucia');
    expect(entry()).toEqual({ accountId: 'bea', locale: 'pt' });
  });

  it('HU-CUE-004 · se va el aviso de que el idioma no se guardó', async () => {
    const { save, preference } = setUp();
    save.mockResolvedValue(FAILED);
    await preference.choose('en');
    expect(preference.problem()).toBeDefined();
    await preference.closeAccount('lucia');
    expect(preference.problem()).toBeUndefined();
  });
});
