import { registrationResponseSchema } from '@katinails/contracts';
import { describe, expect, it } from 'vitest';
import { ServiceError } from '../errors.ts';
import { ANDROID_ORIGIN, failing, form, setUp } from '../testing/registration-setup.ts';

const KEY = 'a1b2c3d4-0000-4000-8000-000000000000';
const otherForm = { ...form, email: 'lucia@hotmail.com', phone: '+59179999999' };
const internal = { error: 'internal_error' };

describe('HU-CUE-001 · registro correcto', () => {
  it('HU-CUE-001 · crea la cuenta y responde solo lo necesario', async () => {
    const { submit, unitOfWork, auth } = setUp();
    const reply = await submit();
    expect(reply.status).toBe(201);
    const [id] = auth.users.keys();
    const { session } = registrationResponseSchema.parse(reply.body);
    expect(reply.body).toStrictEqual({
      session,
      accountId: id,
      email: 'ana.perez@gmail.com',
      emailVerified: false,
    });
    expect(reply.headers.get('cache-control')).toBe('no-store');

    const { accounts, events, audit, keys } = unitOfWork.state;
    expect(accounts).toMatchObject([
      { accountId: id, emailNormalized: 'anaperez@gmail.com', legalVersion: '3.0.0' },
    ]);
    expect(events).toMatchObject([
      { event: 'email_verification_requested', payload: { accountId: id } },
    ]);
    expect(audit).toMatchObject([
      {
        action: 'account_registered',
        entityId: id,
        requestId: reply.headers.get('x-request-id'),
        details: { channel: 'web' },
      },
    ]);
    expect(Object.values(keys)).toMatchObject([{ status: 'done', resourceId: id }]);
  });

  it('HU-CUE-001 · el canal sale del origen de la app Android', async () => {
    const { submit, unitOfWork } = setUp();
    await submit(form, { headers: { Origin: ANDROID_ORIGIN } });
    expect(unitOfWork.state.audit).toMatchObject([{ details: { channel: 'android' } }]);
  });

  it('HU-CUE-001 · la contraseña y la ficha no quedan en ningún lado', async () => {
    const { submit, unitOfWork, auth, lines, reports } = setUp();
    await submit();
    auth.before = failing('signIn', new Error(`falló con ${form.password}`));
    const failed = await submit(otherForm);
    expect(failed.body).toMatchObject(internal);
    expect(lines).toHaveLength(2);
    expect(reports).toHaveLength(1);
    const { keys, hits, events, audit } = unitOfWork.state;
    const written = JSON.stringify([lines, reports, failed.text, keys, hits, events, audit]);
    expect(written).not.toContain(form.password);
    expect(written).not.toContain(form.turnstileToken);
    // Ni la sesión guardada, ni el correo en los registros.
    expect(written).not.toContain('access-');
    expect(JSON.stringify([lines, reports])).not.toMatch(/@|\+591|10\.0\.0/);
  });
});

describe('HU-CUE-001 · solicitudes rechazadas antes de la base', () => {
  it.each([
    ['JSON roto', '{', {}],
    ['cuerpo null', 'null', {}],
    ['campo de más', { ...form, role: 'admin' }, { fields: ['role'] }],
  ])('HU-CUE-001 · %s', async (_case, body, extra) => {
    const { submit, unitOfWork } = setUp();
    const reply = await submit(body);
    expect(reply.status).toBe(400);
    const request_id = reply.headers.get('x-request-id');
    expect(reply.body).toStrictEqual({ error: 'validation_failed', request_id, ...extra });
    expect(unitOfWork.state.keys).toEqual({});
  });

  it.each(['', 'abc', 'a1b2c3d4-0000-1000-8000-000000000000'])(
    'HU-CUE-001 · llave de idempotencia inválida (%j)',
    async (key) => {
      const reply = await setUp().submit({ ...form, turnstileToken: '' }, { key });
      expect(reply.status).toBe(400);
      expect(reply.body).toMatchObject({ error: 'validation_failed', fields: ['idempotencyKey'] });
    },
  );

  it('HU-CUE-001 · ficha de Turnstile con mala forma', async () => {
    const { submit, captcha } = setUp();
    const reply = await submit({ ...form, turnstileToken: '' });
    expect(reply.status).toBe(400);
    expect(reply.body).toMatchObject({ error: 'captcha_failed' });
    expect(captcha.calls).toBe(0);
  });

  it('HU-CUE-001 · cuerpo de más de 16 KB', async () => {
    const reply = await setUp().submit({ ...form, firstNames: 'a'.repeat(17_000) });
    expect(reply.status).toBe(413);
    expect(reply.body).toMatchObject({ error: 'payload_too_large' });
  });
});

describe('HU-CUE-001 · captcha y duplicados', () => {
  it('HU-CUE-001 · Cloudflare rechaza la ficha: no cuenta contra el correo', async () => {
    const { submit, captcha, unitOfWork, auth } = setUp();
    captcha.verify = () => Promise.resolve(false);
    const reply = await submit();
    expect(reply.status).toBe(400);
    expect(reply.body).toMatchObject({ error: 'captcha_failed' });
    expect(auth.users.size).toBe(0);
    // Solo el contador de la IP.
    expect(Object.values(unitOfWork.state.hits)).toEqual([1]);
    expect(Object.values(unitOfWork.state.keys)).toMatchObject([{ status: 'failed' }]);
  });

  it('HU-CUE-001 · con Cloudflare caído nadie pasa', async () => {
    const { submit, captcha, auth, lines } = setUp();
    captcha.verify = () => Promise.reject(new ServiceError('turnstile', 'unreachable'));
    const reply = await submit();
    expect(reply.status).toBe(500);
    expect(reply.body).toMatchObject(internal);
    expect(auth.users.size).toBe(0);
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({
      status: 500,
      failures: [{ stage: 'request', name: 'ServiceError', code: 'turnstile:unreachable' }],
    });
  });

  it.each([
    ['email_taken', { ...otherForm, email: 'anaperez+salon@gmail.com' }],
    ['phone_taken', { ...otherForm, phone: form.phone }],
  ])('HU-CUE-001 · %s: el intento queda contado', async (error, body) => {
    const { submit, unitOfWork, auth } = setUp();
    await submit();
    const reply = await submit(body);
    expect(reply.status).toBe(409);
    expect(reply.body).toMatchObject({ error });
    expect(auth.users.size).toBe(1);
    const total = Object.values(unitOfWork.state.hits).reduce((sum, hits) => sum + hits, 0);
    expect(total).toBe(4);
  });

  it('HU-CUE-001 · Auth ya tiene el correo', async () => {
    const { submit, auth } = setUp();
    auth.users.set('otra', { email: 'ana.perez@gmail.com', password: '' });
    const reply = await submit();
    expect(reply.body).toMatchObject({ error: 'email_taken' });
    expect([...auth.users.keys()]).toEqual(['otra']);
  });

  it('HU-CUE-001 · carrera: la base rechaza al segundo y su usuaria se borra', async () => {
    const { submit, auth, unitOfWork } = setUp();
    // Otra cuenta con el mismo correo normalizado aparece después de buscar duplicados.
    auth.before = (operation) => {
      if (operation !== 'createUser') return;
      const [first] = unitOfWork.state.accounts;
      if (first) first.emailNormalized = 'lucia@hotmail.com';
    };
    await submit();
    const reply = await submit(otherForm);
    expect(reply.status).toBe(409);
    expect(reply.body).toMatchObject({ error: 'email_taken' });
    expect(auth.users.size).toBe(1);
    expect(unitOfWork.state.accounts).toHaveLength(1);
  });
});

describe('HU-CUE-001 · límites', () => {
  it('HU-CUE-001 · el sexto registro por IP se rechaza sin dejar llave', async () => {
    const { submit, unitOfWork, captcha } = setUp();
    captcha.verify = () => Promise.resolve(false);
    const headers = { 'CF-Connecting-IP': '10.1.1.1' };
    for (let count = 1; count <= 5; count += 1) await submit(form, { headers });
    const reply = await submit(form, { headers });
    expect(reply.status).toBe(429);
    expect(reply.body).toMatchObject({ error: 'rate_limited', retryAfter: 3600 });
    expect(Object.keys(unitOfWork.state.keys)).toHaveLength(5);
  });

  it('HU-CUE-001 · el cuarto intento por correo se rechaza y libera la llave', async () => {
    const { submit, unitOfWork } = setUp();
    for (let count = 1; count <= 3; count += 1) await submit();
    // Los puntos de Gmail no dan más intentos.
    const reply = await submit({ ...form, email: 'an.aperez@gmail.com' }, { key: KEY });
    expect(reply.body).toMatchObject({ error: 'rate_limited' });
    expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'failed' });
  });
});
