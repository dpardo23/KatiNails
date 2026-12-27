import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveResult } from './locale-preference.ts';
import { FAILED, PHONE, setUp, settle } from './testing-phone.ts';

const LIMITED: SaveResult = {
  kind: 'unsaved',
  isFinal: true,
  problem: { kind: 'rate_limited', seconds: 60 },
};

let phone: ReturnType<typeof setUp>;
beforeEach(() => {
  phone = setUp();
});

const pause = () => new Promise((resolve) => setTimeout(resolve, 30));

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

describe('HU-GEN-007 · Si la sesión pasa a otra cuenta durante el envío', () => {
  it.each([
    ['sin idioma guardado', undefined],
    ['con el suyo guardado', { accountId: 'ana', locale: 'pt' }],
  ])('HU-GEN-007 · %s, lo de la anterior no queda en el teléfono', async (_case, own) => {
    phone.save.mockImplementationOnce(() => {
      phone.state.accountId = 'ana';
      if (own) phone.keep(own);
      return Promise.resolve({ kind: 'signed_out' });
    });
    await phone.preference.choose('en');
    expect(phone.stored.has(PHONE)).toBe(false);
    expect(phone.entry()).toEqual(own ?? null);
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
