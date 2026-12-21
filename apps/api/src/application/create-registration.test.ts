import { describe, expect, it } from 'vitest';
import { ServiceError } from '../errors.ts';
import { failing, form, setUp } from '../testing/registration-setup.ts';

const KEY = 'a1b2c3d4-0000-4000-8000-000000000000';
const otherForm = { ...form, email: 'lucia@hotmail.com', phone: '+59179999999' };
const internal = { error: 'internal_error' };
const MINUTE_MS = 60_000;

describe('HU-CUE-001 · idempotencia', () => {
  it('HU-CUE-001 · un reintento recibe la misma respuesta sin repetir nada', async () => {
    const { submit, captcha, unitOfWork, auth } = setUp();
    const first = await submit(form, { key: KEY });
    const hits = structuredClone(unitOfWork.state.hits);
    const second = await submit(form, { key: KEY.toUpperCase() });
    expect(second.status).toBe(201);
    expect(second.text).toBe(first.text);
    expect(captcha.calls).toBe(1);
    expect(auth.sessions).toBe(1);
    expect(unitOfWork.state.hits).toEqual(hits);
  });

  it('HU-CUE-001 · la misma llave con otro contenido', async () => {
    const { submit } = setUp();
    await submit(form, { key: KEY });
    const reply = await submit(otherForm, { key: KEY });
    expect(reply.status).toBe(409);
    expect(reply.body).toMatchObject({ error: 'idempotency_key_reused' });
  });

  it('HU-CUE-001 · dos envíos a la vez: uno crea y el otro espera', async () => {
    const { submit, auth } = setUp();
    const replies = await Promise.all([submit(form, { key: KEY }), submit(form, { key: KEY })]);
    expect(replies.map(({ status }) => status).toSorted()).toEqual([201, 409]);
    expect(auth.users.size).toBe(1);
  });

  it('HU-CUE-001 · si otra solicitud inserta la llave antes, no cuenta doble', async () => {
    const { submit, unitOfWork } = setUp();
    await submit(form, { key: KEY });
    const hits = structuredClone(unitOfWork.state.hits);
    const row = unitOfWork.state.keys[KEY];
    if (!row) throw new Error('falta la llave');
    // La primera búsqueda no la ve; al insertar, ya está.
    unitOfWork.state.keys = {};
    let inserts = 0;
    unitOfWork.before = (operation) => {
      if (operation === 'insert') inserts += 1;
      if (operation === 'insert') unitOfWork.state.keys[KEY] = row;
      if (operation === 'find' && inserts > 0) unitOfWork.state.keys[KEY] = row;
    };
    const reply = await submit(form, { key: KEY });
    expect(reply.status).toBe(201);
    expect(inserts).toBe(1);
    expect(unitOfWork.state.hits).toEqual(hits);
  });

  it('HU-CUE-001 · una llave abandonada se retoma recién a los 5 minutos', async () => {
    const { submit, unitOfWork } = setUp();
    // La instancia muere: no llega a liberar la llave.
    unitOfWork.before = (operation) => {
      if (operation === 'complete' || operation === 'release') throw new Error('sin conexión');
    };
    expect((await submit(form, { key: KEY })).status).toBe(500);
    unitOfWork.before = () => undefined;
    unitOfWork.now += 4 * MINUTE_MS;
    expect((await submit(form, { key: KEY })).body).toMatchObject({ error: 'request_in_progress' });
    unitOfWork.now += 2 * MINUTE_MS;
    expect((await submit(form, { key: KEY })).status).toBe(201);
    expect(unitOfWork.state.accounts).toHaveLength(1);
  });

  it('HU-CUE-001 · quien perdió la llave no guarda nada y borra su usuaria', async () => {
    const { submit, unitOfWork, auth } = setUp();
    auth.before = (operation) => {
      const row = unitOfWork.state.keys[KEY];
      if (operation === 'createUser' && row) row.lease = 'de otra solicitud';
    };
    const reply = await submit(form, { key: KEY });
    expect(reply.body).toMatchObject(internal);
    expect(auth.users.size).toBe(0);
    expect(unitOfWork.state.accounts).toEqual([]);
    expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'in_progress' });
  });

  it('HU-CUE-001 · una respuesta guardada que no se puede abrir es un error interno', async () => {
    const { submit, unitOfWork, lines } = setUp();
    await submit(form, { key: KEY });
    const row = unitOfWork.state.keys[KEY];
    if (row) row.response = { status: 201, body: btoa('esto no es una respuesta cifrada') };
    const reply = await submit(form, { key: KEY });
    expect(reply.status).toBe(500);
    const request_id = reply.headers.get('x-request-id');
    expect(reply.body).toStrictEqual({ ...internal, request_id });
    expect(lines[1]).toContain('OperationError');
  });
});

describe('HU-CUE-001 · compensación', () => {
  it('HU-CUE-001 · si falla la base, borra la usuaria y la llave queda libre', async () => {
    const { submit, unitOfWork, auth } = setUp();
    unitOfWork.before = failing('record', new Error('sin base'), 1);
    expect((await submit(form, { key: KEY })).body).toMatchObject(internal);
    expect(auth.users.size).toBe(0);
    expect(unitOfWork.state.accounts).toEqual([]);
    expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'failed', resourceId: null });
    expect((await submit(form, { key: KEY })).status).toBe(201);
  });

  it('HU-CUE-001 · si Auth no responde al crear, igual borra a la usuaria', async () => {
    const { submit, auth } = setUp();
    const deleted: string[] = [];
    auth.before = (operation) => {
      if (operation === 'createUser') throw new ServiceError('auth', 'unreachable');
      deleted.push(operation);
    };
    expect((await submit()).status).toBe(500);
    expect(deleted).toEqual(['deleteUser']);
  });

  it('HU-CUE-001 · reintenta el borrado una vez', async () => {
    const { submit, unitOfWork, auth, reports } = setUp();
    unitOfWork.before = failing('create', new Error('sin base'));
    auth.before = failing('deleteUser', new Error('sin Auth'), 1);
    await submit();
    expect(auth.users.size).toBe(0);
    expect(reports[0]?.failures).toHaveLength(1);
  });

  it('HU-CUE-001 · un borrado imposible queda registrado', async () => {
    const { submit, unitOfWork, auth, reports } = setUp();
    unitOfWork.before = failing('create', new Error('sin base'));
    auth.before = failing('deleteUser', new ServiceError('auth', 'delete_user:500'));
    await submit();
    expect(reports[0]?.failures).toMatchObject([
      { stage: 'delete_user', code: 'auth:delete_user:500' },
      { stage: 'request' },
    ]);
  });

  it('HU-CUE-001 · si solo falla la sesión, el reintento no repite el registro', async () => {
    const { submit, unitOfWork, auth, captcha } = setUp();
    auth.before = failing('signIn', new ServiceError('auth', 'sign_in:500'), 1);
    expect((await submit(form, { key: KEY })).body).toMatchObject(internal);
    const [id] = auth.users.keys();
    expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'failed', resourceId: id });

    const reply = await submit(form, { key: KEY });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({ accountId: id });
    expect(captcha.calls).toBe(1);
    expect(unitOfWork.state.accounts).toHaveLength(1);
  });
});
