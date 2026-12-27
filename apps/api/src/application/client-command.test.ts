import { describe, expect, it } from 'vitest';
import {
  type Account,
  type Setup,
  KEY,
  SECOND_MS,
  logged,
  newAccount,
  start,
  wrong,
} from '../testing/email-verification-setup.ts';
import { failing, form } from '../testing/registration-setup.ts';

describe('HU-CUE-002 · un intento por llave', () => {
  it('HU-CUE-002 · un reintento recibe el mismo texto, sin contar otro intento', async () => {
    const { ana, code, unitOfWork, setup } = await start();
    const first = await ana.verify(wrong(code), KEY);
    // También mucho después: un rechazo definitivo no se vuelve a calcular.
    unitOfWork.now += 3600 * SECOND_MS;
    const second = await ana.verify(wrong(code), KEY);
    expect([second.status, second.text]).toEqual([first.status, first.text]);
    expect(unitOfWork.state.codes[ana.accountId]?.attempts).toBe(1);
    expect(logged(setup)).toEqual(['ok', 'code_invalid', 'code_invalid']);
  });

  it('HU-CUE-002 · dos intentos en paralelo cuentan dos', async () => {
    const { ana, code, unitOfWork } = await start();
    const replies = await Promise.all([ana.verify(wrong(code)), ana.verify(wrong(code, 2))]);
    const left = replies.map(({ body }) => (body as { attemptsLeft: number }).attemptsLeft);
    expect(left.toSorted()).toEqual([3, 4]);
    expect(unitOfWork.state.codes[ana.accountId]?.attempts).toBe(2);
  });

  it('HU-CUE-002 · la llave de otra usuaria no se ve ni choca', async () => {
    const { ana, code, setup, unitOfWork } = await start();
    await ana.verify(wrong(code), KEY);
    const lucia = await newAccount(setup, { email: 'lucia@hotmail.com' });
    const reply = await lucia.verify(await lucia.sentCode(), KEY);
    expect(reply.status).toBe(200);
    // Una llave sin dueña, como la del registro, tampoco.
    expect((await setup.submit({ ...form, email: 'eva@correo.com' }, { key: KEY })).status).toBe(
      201,
    );
    expect(unitOfWork.state.verified).not.toHaveProperty(ana.accountId);
  });

  it('HU-CUE-002 · la misma llave no sirve para otro código ni para el otro comando', async () => {
    const { ana, code } = await start();
    await ana.verify(wrong(code), KEY);
    for (const reply of [await ana.verify(code, KEY), await ana.requestCode(KEY)]) {
      expect(reply.status).toBe(409);
      expect(reply.body).toMatchObject({ error: 'idempotency_key_reused' });
    }
  });

  /** Los tres efectos posibles: un intento contado, el correo verificado y un código nuevo. */
  const EFFECTS = [
    ['código incorrecto', (ana: Account, code: string) => ana.verify(wrong(code), KEY), 422],
    ['código correcto', (ana: Account, code: string) => ana.verify(code, KEY), 200],
    ['código nuevo', (ana: Account) => ana.requestCode(KEY), 202],
  ] as const;

  /** Lo que guarda un comando, sin las llaves ni el límite general. */
  const effects = ({ unitOfWork }: Setup) => {
    const { codes, verified, events, audit } = unitOfWork.state;
    return structuredClone({ codes, verified, events, audit });
  };

  it.each(EFFECTS)(
    'HU-CUE-002 · %s: si falla al completar la llave no queda nada, y el reintento da lo normal',
    async (_case, send, status) => {
      const { ana, code, unitOfWork, setup } = await start();
      unitOfWork.now += 61 * SECOND_MS;
      const before = effects(setup);
      unitOfWork.before = failing('complete', new Error('sin base'), 1);
      expect((await send(ana, code)).status).toBe(500);
      expect(effects(setup)).toEqual(before);

      const retry = await send(ana, code);
      expect(retry.status).toBe(status);
      if (status === 422) expect(retry.body).toMatchObject({ attemptsLeft: 4 });
      const after = effects(setup);
      expect(after).not.toEqual(before);
      expect((await send(ana, code)).text).toBe(retry.text);
      expect(effects(setup)).toEqual(after);
    },
  );

  it.each(EFFECTS)(
    'HU-CUE-002 · %s: quien perdió el turno de la llave no guarda nada',
    async (_case, send) => {
      const { ana, code, unitOfWork, setup } = await start();
      unitOfWork.now += 61 * SECOND_MS;
      const before = effects(setup);
      const row = () => unitOfWork.state.keys[`${ana.accountId}:${KEY}`];
      unitOfWork.before = (operation) => {
        const taken = row();
        if (operation === 'lockContact' && taken) taken.lease = 'de otra solicitud';
      };
      expect((await send(ana, code)).status).toBe(500);
      expect(effects(setup)).toEqual(before);
    },
  );

  it('HU-CUE-002 · si falla al verificar, no se guarda nada y el mismo envío sirve después', async () => {
    const { ana, code, unitOfWork } = await start();
    unitOfWork.before = failing('record', new Error('sin base'), 1);
    expect((await ana.verify(code, KEY)).status).toBe(500);
    expect(unitOfWork.state.verified).toEqual({});
    expect((await ana.verify(code, KEY)).status).toBe(200);
  });
});
