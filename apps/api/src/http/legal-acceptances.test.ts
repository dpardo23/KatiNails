import { describe, expect, it } from 'vitest';
import { KEY, newAccount } from '../testing/email-verification-setup.ts';
import { failing, sessionOf, setUp } from '../testing/registration-setup.ts';

const TERMS = { document: 'terms', version: '3.1.0' } as const;
const PRIVACY = { document: 'privacy', version: '3.1.0' } as const;
const FIREFOX = 'Mozilla/5.0 (Android 16; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0';

/** Una clienta con "3.0.0" aceptada, y "3.1.0" recién publicada en los dos documentos. */
async function start() {
  const setup = setUp();
  const { unitOfWork, post } = setup;
  const { accountId } = await newAccount(setup, { ageDeclaration: 'minor_14_18' });
  unitOfWork.state.legalVersions = [TERMS, PRIVACY];
  const before = structuredClone(unitOfWork.state.acceptances);
  const accept = (documents: unknown, { key, role }: { key?: string; role?: string } = {}) =>
    post(
      '/legal-acceptances',
      { documents },
      { headers: { ...sessionOf(accountId, role), 'User-Agent': FIREFOX }, ...(key && { key }) },
    );
  /** Lo guardado después de publicar "3.1.0". */
  const added = () => unitOfWork.state.acceptances.slice(before.length);
  return { ...setup, accountId, accept, added };
}

describe('HU-CUE-008 · aceptar una versión nueva', () => {
  it('HU-CUE-008 · guarda cada documento con el idioma del perfil, la edad ya declarada y el dispositivo', async () => {
    const { accept, added, unitOfWork, accountId } = await start();
    const { audit, events } = structuredClone(unitOfWork.state);
    const [account] = unitOfWork.state.accounts;
    if (account) account.form.locale = 'pt';

    const reply = await accept([TERMS, PRIVACY]);
    expect([reply.status, reply.body]).toEqual([200, { documents: [TERMS, PRIVACY] }]);
    const saved = {
      accountId,
      locale: 'pt',
      ageDeclaration: 'minor_14_18',
      device: { type: 'mobile', os: 'Android', browser: 'Firefox' },
    };
    expect(added()).toEqual([
      { ...saved, ...TERMS },
      { ...saved, ...PRIVACY },
    ]);
    // El registro es la evidencia: no se repite en la auditoría.
    expect(unitOfWork.state).toMatchObject({ audit, events });
  });

  it('HU-CUE-008 · aceptar otra vez responde igual y no duplica', async () => {
    const { accept, added } = await start();
    const first = await accept([TERMS]);
    const second = await accept([TERMS]);
    expect([second.status, second.text]).toEqual([200, first.text]);
    expect(added()).toHaveLength(1);
  });

  it.each([
    ['la vencida al final', [TERMS, { ...PRIVACY, version: '3.0.0' }]],
    ['la vencida al principio', [{ ...PRIVACY, version: '3.0.0' }, TERMS]],
    ['una que no existe', [{ ...TERMS, version: '9.9.9' }]],
  ])(
    'HU-CUE-008 · con una versión que no es la vigente no guarda ninguna: %s',
    async (_case, documents) => {
      const { accept, added } = await start();
      const reply = await accept(documents);
      expect(reply.status).toBe(409);
      expect(reply.body).toMatchObject({ error: 'legal_version_outdated' });
      expect(added()).toEqual([]);
    },
  );

  it.each([
    ['lista vacía', []],
    ['documento repetido', [TERMS, TERMS]],
  ])('HU-CUE-008 · cuerpo inválido: %s', async (_case, documents) => {
    const { accept, added } = await start();
    const reply = await accept(documents);
    expect(reply.status).toBe(400);
    expect(reply.body).toMatchObject({ error: 'validation_failed', fields: ['documents'] });
    expect(added()).toEqual([]);
  });

  it('HU-CUE-008 · si falla al completar la llave, no queda ninguna aceptación', async () => {
    const { accept, added, unitOfWork } = await start();
    unitOfWork.before = failing('complete', new Error('sin base'), 1);
    expect((await accept([TERMS], { key: KEY })).status).toBe(500);
    expect(added()).toEqual([]);
    expect((await accept([TERMS], { key: KEY })).status).toBe(200);
  });
});

describe('HU-CUE-008 · quién puede aceptar', () => {
  it('HU-CUE-008 · sin sesión responde 401 y no guarda', async () => {
    const { post, added } = await start();
    const reply = await post('/legal-acceptances', { documents: [TERMS] });
    expect(reply.status).toBe(401);
    expect(reply.body).toMatchObject({ error: 'unauthorized' });
    expect(added()).toEqual([]);
  });

  it.each(['employee', 'admin'])(
    'HU-CUE-008 · %s no acepta, aunque tenga aceptaciones de antes',
    async (role) => {
      const { accept, added } = await start();
      const reply = await accept([TERMS], { role });
      expect(reply.status).toBe(403);
      expect(reply.body).toMatchObject({ error: 'forbidden' });
      expect(added()).toEqual([]);
    },
  );

  it.each(['acceptances', 'accounts'] as const)(
    'HU-CUE-008 · una cuenta sin %s recibe forbidden, y la misma llave sirve al completarla',
    async (missing) => {
      const { accept, unitOfWork } = await start();
      const complete = unitOfWork.state;
      unitOfWork.state = { ...structuredClone(complete), [missing]: [] };
      const reply = await accept([TERMS], { key: KEY });
      expect(reply.status).toBe(403);
      expect(reply.body).toMatchObject({ error: 'forbidden' });
      expect(unitOfWork.state.acceptances).toHaveLength(missing === 'acceptances' ? 0 : 2);

      unitOfWork.state[missing] = complete[missing] as never;
      expect((await accept([TERMS], { key: KEY })).status).toBe(200);
    },
  );
});
