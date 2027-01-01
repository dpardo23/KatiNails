import { describe, expect, it } from 'vitest';
import type { NewAccount } from '../ports/repositories.ts';
import { KEY } from '../testing/email-verification-setup.ts';
import { failing, sessionOf, setUp } from '../testing/registration-setup.ts';

const ACCOUNT_ID = 'cuenta-de-ana';
const PHONE = '+59171234567';
const FIREFOX = 'Mozilla/5.0 (Android 16; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0';
const DEVICE = { type: 'mobile', os: 'Android', browser: 'Firefox' };
const STEP = {
  firstNames: 'Ana',
  lastNames: 'Pérez',
  phone: PHONE,
  ageDeclaration: 'minor_14_18',
  acceptLegal: true,
  locale: 'pt',
};

/** Otra clienta, con su correo y su celular. */
const OTHER: NewAccount = {
  accountId: 'otra-clienta',
  form: {
    firstNames: 'Lucía',
    lastNames: 'Rojas',
    email: 'lucia@hotmail.com',
    phone: '+59176543210',
    ageDeclaration: 'adult',
    locale: 'es',
  },
  emailNormalized: 'lucia@hotmail.com',
  legalVersion: '3.0.0',
  device: DEVICE,
};
const withForm = (changes: Partial<NewAccount['form']>): NewAccount => ({
  ...OTHER,
  form: { ...OTHER.form, ...changes },
});
const sameEmail: NewAccount = { ...OTHER, emailNormalized: 'anaperez@gmail.com' };
const samePhone = withForm({ phone: PHONE });
const sameBoth: NewAccount = { ...samePhone, emailNormalized: 'anaperez@gmail.com' };
const sameAccount: NewAccount = { ...samePhone, accountId: ACCOUNT_ID };

/** Una persona que entró con Google y todavía no tiene perfil. */
function start() {
  const setup = setUp();
  const { unitOfWork, post } = setup;
  unitOfWork.googleEmail = 'Ana.Perez@Gmail.com';
  const send = (changes: object = {}, { key, role }: { key?: string; role?: string } = {}) =>
    post(
      '/google-registrations',
      { ...STEP, ...changes },
      { headers: { ...sessionOf(ACCOUNT_ID, role), 'User-Agent': FIREFOX }, ...(key && { key }) },
    );
  const nothing = { accounts: [], acceptances: [], verified: {}, audit: [], events: [] };
  return { ...setup, send, nothing };
}

describe('HU-CUE-020 · paso de primera vez', () => {
  it('HU-CUE-020 · guarda la cuenta con el correo de Google, ya verificado, y lo que aceptó', async () => {
    const { send, unitOfWork } = start();
    const reply = await send();
    expect([reply.status, reply.text]).toEqual([201, '{"profileComplete":true}']);
    const { accounts, acceptances, verified, events } = unitOfWork.state;
    expect(accounts).toMatchObject([
      {
        accountId: ACCOUNT_ID,
        form: {
          firstNames: 'Ana',
          lastNames: 'Pérez',
          phone: PHONE,
          email: 'ana.perez@gmail.com',
          locale: 'pt',
        },
        emailNormalized: 'anaperez@gmail.com',
      },
    ]);
    const accepted = {
      accountId: ACCOUNT_ID,
      version: '3.0.0',
      locale: 'pt',
      ageDeclaration: 'minor_14_18',
      device: DEVICE,
    };
    expect(acceptances).toHaveLength(2);
    expect(acceptances).toEqual(
      expect.arrayContaining([
        { ...accepted, document: 'terms' },
        { ...accepted, document: 'privacy' },
      ]),
    );
    expect(Object.keys(verified)).toEqual([ACCOUNT_ID]);
    // Google ya comprobó el correo: no se envía ningún código.
    expect(events).toEqual([]);
  });

  it('HU-CUE-020 · sin celular, el perfil queda incompleto', async () => {
    const { send, unitOfWork } = start();
    expect((await send({ phone: undefined })).body).toEqual({ profileComplete: false });
    expect(unitOfWork.state.accounts[0]?.form.phone).toBeUndefined();
  });

  it('HU-CUE-020 · queda en la auditoría con el canal, sin datos personales', async () => {
    const { send, unitOfWork } = start();
    const reply = await send();
    expect(unitOfWork.state.audit).toStrictEqual([
      {
        action: 'account_registered',
        entityType: 'account',
        entityId: ACCOUNT_ID,
        requestId: reply.headers.get('x-request-id'),
        device: DEVICE,
        details: { channel: 'google' },
      },
    ]);
  });

  it('HU-CUE-020 · un reintento con la misma llave recibe la misma respuesta', async () => {
    const { send, unitOfWork } = start();
    const first = await send({}, { key: KEY });
    const retry = await send({}, { key: KEY });
    expect([retry.status, retry.text]).toEqual([first.status, first.text]);
    expect(unitOfWork.state.accounts).toHaveLength(1);
  });
});

describe('HU-CUE-020 · rechazos', () => {
  it.each([
    ['celular de otra clienta', samePhone, 'phone_taken'],
    ['correo de otra cuenta', sameEmail, 'email_taken'],
    ['correo y celular de otra cuenta', sameBoth, 'email_taken'],
    ['perfil ya creado, con su propio celular', sameAccount, 'profile_already_exists'],
  ])('HU-CUE-020 · %s: no guarda nada', async (_case, other, error) => {
    const { send, unitOfWork } = start();
    unitOfWork.state.accounts = [other];
    const reply = await send();
    expect(reply.status).toBe(409);
    const request_id = reply.headers.get('x-request-id');
    expect(reply.body).toStrictEqual({ error, request_id });
    expect(unitOfWork.state).toMatchObject({ accounts: [other], acceptances: [], audit: [] });
  });

  it('HU-CUE-020 · sin cuenta de Google: forbidden, o profile_already_exists si ya tiene perfil', async () => {
    const { send, unitOfWork, nothing } = start();
    unitOfWork.googleEmail = null;
    const reply = await send();
    expect(reply.status).toBe(403);
    expect(reply.body).toMatchObject({ error: 'forbidden' });
    expect(unitOfWork.state).toMatchObject(nothing);
    unitOfWork.state.accounts = [sameAccount];
    expect((await send()).body).toMatchObject({ error: 'profile_already_exists' });
  });

  it.each([{ role: 'admin' }, { email: 'otra@gmail.com' }])(
    'HU-CUE-020 · un campo de más no llega a la base: %j',
    async (extra) => {
      const { send, unitOfWork } = start();
      const reply = await send(extra);
      expect(reply.status).toBe(400);
      const fields = Object.keys(extra);
      expect(reply.body).toMatchObject({ error: 'validation_failed', fields });
      expect(unitOfWork.state.keys).toEqual({});
    },
  );

  it('HU-CUE-020 · sin sesión responde 401, y el personal recibe forbidden', async () => {
    const { send, post, unitOfWork, nothing } = start();
    expect((await post('/google-registrations', STEP)).status).toBe(401);
    for (const role of ['employee', 'admin']) {
      const reply = await send({}, { role });
      expect(reply.status).toBe(403);
      expect(reply.body).toMatchObject({ error: 'forbidden' });
    }
    expect(unitOfWork.state).toMatchObject(nothing);
  });
});

describe('HU-CUE-020 · carreras y fallas', () => {
  it.each([
    ['el celular', samePhone, 'phone_taken'],
    ['el correo', sameEmail, 'email_taken'],
    ['el correo y el celular', sameBoth, 'email_taken'],
    ['el perfil', sameAccount, 'profile_already_exists'],
  ])(
    'HU-CUE-020 · si otro pedido guarda %s en medio, no queda nada y la llave sigue libre',
    async (_case, other, error) => {
      const { send, unitOfWork, nothing } = start();
      unitOfWork.before = (operation) => {
        if (operation === 'createProfile') unitOfWork.state.accounts.push(other);
      };
      const reply = await send({}, { key: KEY });
      expect(reply.status).toBe(409);
      expect(reply.body).toMatchObject({ error });
      expect(unitOfWork.state).toMatchObject(nothing);
      expect(unitOfWork.state.keys[`${ACCOUNT_ID}:${KEY}`]).toMatchObject({ status: 'failed' });
    },
  );

  it.each(['createProfile', 'markVerified', 'record', 'complete'])(
    'HU-CUE-020 · si falla %s no queda nada, y la misma llave sirve después',
    async (operation) => {
      const { send, unitOfWork, nothing } = start();
      unitOfWork.before = failing(operation, new Error('sin base'), 1);
      const reply = await send({}, { key: KEY });
      expect(reply.status).toBe(500);
      expect(reply.body).toMatchObject({ error: 'internal_error' });
      expect(unitOfWork.state).toMatchObject(nothing);
      expect((await send({}, { key: KEY })).status).toBe(201);
    },
  );

  it('HU-CUE-020 · ni el correo ni el celular ni los nombres llegan al registro', async () => {
    const { send, unitOfWork, lines, reports } = start();
    unitOfWork.before = failing('markVerified', new Error('falló con ana.perez@gmail.com'), 1);
    await send();
    await send();
    const written = JSON.stringify([lines, reports, unitOfWork.state.audit]).toLowerCase();
    for (const secret of ['gmail.com', PHONE, STEP.lastNames.toLowerCase()])
      expect(written).not.toContain(secret);
  });
});
