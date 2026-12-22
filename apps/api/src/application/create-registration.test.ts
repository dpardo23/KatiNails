import { describe, expect, it } from 'vitest';
import { ApiError, ServiceError } from '../errors.ts';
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

describe('HU-CUE-001 · respuesta guardada', () => {
  it('HU-CUE-001 · a los 5 minutos no se devuelve la sesión guardada: se pide otra', async () => {
    const { submit, unitOfWork, auth, captcha } = setUp();
    const first = await submit(form, { key: KEY });
    const stored = unitOfWork.state.keys[KEY]?.response?.body;
    unitOfWork.now += 4 * MINUTE_MS;
    expect((await submit(form, { key: KEY })).text).toBe(first.text);
    unitOfWork.now += 2 * MINUTE_MS;
    const later = await submit(form, { key: KEY });
    expect(later.status).toBe(201);
    expect(later.text).not.toBe(first.text);
    expect(auth.sessions).toBe(2);
    expect(captcha.calls).toBe(1);
    expect(auth.users.size).toBe(1);
    expect(unitOfWork.state.keys[KEY]?.response?.body).not.toBe(stored);
    // La nueva queda guardada, otra vez por 5 minutos.
    expect((await submit(form, { key: KEY })).text).toBe(later.text);
  });

  it('HU-CUE-001 · pasado ese tiempo, otro contenido sigue sin entrar', async () => {
    const { submit, unitOfWork, auth } = setUp();
    await submit(form, { key: KEY });
    unitOfWork.now += 6 * MINUTE_MS;
    const reply = await submit({ ...form, password: 'otra frase larga' }, { key: KEY });
    expect(reply.body).toMatchObject({ error: 'idempotency_key_reused' });
    expect(auth.sessions).toBe(1);
  });
});

describe('HU-CUE-001 · ficha de Turnstile de un solo uso', () => {
  it('HU-CUE-001 · tras una falla nuestra, la misma ficha vale con la misma llave', async () => {
    const { submit, auth, captcha } = setUp();
    auth.before = failing('createUser', new ServiceError('auth', 'create_user:500'), 1);
    expect((await submit(form, { key: KEY })).status).toBe(500);
    expect((await submit(form, { key: KEY })).status).toBe(201);
    expect(captcha.calls).toBe(2);
  });

  it('HU-CUE-001 · con otra llave, la misma ficha no vale', async () => {
    const { submit } = setUp();
    await submit({ ...form, turnstileToken: 'repetida' });
    const reply = await submit({ ...otherForm, turnstileToken: 'repetida' });
    expect(reply.body).toMatchObject({ error: 'captcha_failed' });
  });
});

describe('HU-CUE-001 · altas a medias', () => {
  const email = 'ana.perez@gmail.com';
  const abandoned = { state: 'abandoned', id: 'huérfana' } as const;

  /** Como la base: la usuaria sin perfil con ese correo es propia si lleva la misma marca. */
  function orphanOf(auth: ReturnType<typeof setUp>['auth'], other: 'in_progress' | 'abandoned') {
    return (value: string, keyMark: string) => {
      const found = [...auth.users].find(([, user]) => user.email === value);
      if (!found) return null;
      const [id, user] = found;
      if (user.keyMark === keyMark) return { state: 'own', id } as const;
      return other === 'abandoned' ? { state: other, id } : { state: other };
    };
  }

  it('HU-CUE-001 · la API murió entre crear la usuaria y guardar el perfil', async () => {
    const { submit, unitOfWork, auth } = setUp();
    auth.users.set('huérfana', { email, password: 'otra', keyMark: 'de otra llave' });
    unitOfWork.findOrphan = (value) => (value === email ? abandoned : null);
    const reply = await submit();
    expect(reply.status).toBe(201);
    const [id] = auth.users.keys();
    expect(auth.users.size).toBe(1);
    expect(id).not.toBe('huérfana');
    expect(reply.body).toMatchObject({ accountId: id });
  });

  it('HU-CUE-001 · el reintento con la misma llave sigue con la usuaria que dejó', async () => {
    const { submit, unitOfWork, auth } = setUp();
    unitOfWork.before = failing('actAsClient', new Error('sin base'), 1);
    auth.before = failing('deleteUser', new ServiceError('auth', 'unreachable'), 2);
    expect((await submit(form, { key: KEY })).status).toBe(500);
    const [left] = auth.users.keys();
    unitOfWork.findOrphan = orphanOf(auth, 'in_progress');
    const reply = await submit(form, { key: KEY });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({ accountId: left });
    expect([...auth.users.keys()]).toEqual([left]);
    expect(unitOfWork.state.accounts.map(({ accountId }) => accountId)).toEqual([left]);
  });

  it('HU-CUE-001 · Auth creó la usuaria pero respondió con error: se sigue con ella', async () => {
    const { submit, unitOfWork, auth } = setUp();
    const createUser = auth.createUser.bind(auth);
    // Como el adaptador: el primer intento la crea y falla; el segundo dice que el correo existe.
    auth.createUser = async (user) => {
      await createUser(user);
      throw new ApiError('email_taken');
    };
    unitOfWork.findOrphan = orphanOf(auth, 'in_progress');
    const reply = await submit();
    expect(reply.status).toBe(201);
    const [id] = auth.users.keys();
    expect(auth.users.size).toBe(1);
    expect(reply.body).toMatchObject({ accountId: id });
  });

  it('HU-CUE-001 · otra alta a medias de hace menos de 5 minutos: intentar en unos minutos', async () => {
    const { submit, unitOfWork, auth } = setUp();
    auth.users.set('en curso', { email, password: 'otra', keyMark: 'de otra llave' });
    unitOfWork.findOrphan = orphanOf(auth, 'in_progress');
    const reply = await submit();
    expect(reply.status).toBe(409);
    expect(reply.body).toMatchObject({ error: 'request_in_progress' });
    expect([...auth.users.keys()]).toEqual(['en curso']);
  });

  it('HU-CUE-001 · Auth creó la usuaria tarde, después de vencer el tiempo', async () => {
    const { submit, unitOfWork, auth } = setUp();
    let late = '';
    const createUser = auth.createUser.bind(auth);
    auth.createUser = (user) => {
      late = user.id;
      return Promise.reject(new ServiceError('auth', 'unreachable'));
    };
    expect((await submit()).status).toBe(500);
    // El borrado ya pasó cuando Auth termina el alta.
    auth.createUser = createUser;
    auth.users.set(late, { email, password: form.password, keyMark: 'del primer envío' });
    unitOfWork.findOrphan = orphanOf(auth, 'in_progress');
    expect((await submit()).body).toMatchObject({ error: 'request_in_progress' });
    // Recién a los 5 minutos la base la da por abandonada.
    unitOfWork.findOrphan = orphanOf(auth, 'abandoned');
    expect((await submit()).status).toBe(201);
    expect(auth.users.has(late)).toBe(false);
  });

  it('HU-CUE-001 · repite el alta una sola vez', async () => {
    const { submit, unitOfWork, auth } = setUp();
    let creations = 0;
    auth.createUser = () => {
      creations += 1;
      return Promise.reject(new ApiError('email_taken'));
    };
    unitOfWork.findOrphan = () => abandoned;
    expect((await submit()).body).toMatchObject({ error: 'email_taken' });
    expect(creations).toBe(2);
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
