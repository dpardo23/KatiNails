import { signInResponseSchema } from '@katinails/contracts';
import { describe, expect, it } from 'vitest';
import { failing, form } from '../testing/registration-setup.ts';
import { EMAIL, startSignIn, WRONG } from '../testing/sign-in-setup.ts';

describe('HU-CUE-003 · inicio de sesión', () => {
  it('HU-CUE-003 · entra sin sesión previa y responde solo lo necesario', async () => {
    const { enter, accountId } = await startSignIn();
    const reply = await enter();
    expect(reply.status).toBe(201);
    const { session } = signInResponseSchema.parse(reply.body);
    expect(reply.body).toStrictEqual({ session, accountId, email: EMAIL, emailVerified: false });
    expect(reply.headers.get('cache-control')).toBe('no-store');
  });

  it('HU-CUE-003 · con el correo verificado lo dice', async () => {
    const { enter, accountId, unitOfWork } = await startSignIn();
    unitOfWork.state.verified[accountId] = new Date();
    expect((await enter()).body).toMatchObject({ emailVerified: true });
  });

  it('HU-CUE-003 · una cuenta de Auth sin perfil entra con el correo sin verificar', async () => {
    const { enter, auth } = await startSignIn();
    auth.users.set('sin-perfil', { email: 'x@correo.com', password: 'cualquiera', keyMark: '' });
    const reply = await enter({ email: 'x@correo.com', password: 'cualquiera' });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({ accountId: 'sin-perfil', emailVerified: false });
  });

  it('HU-CUE-003 · el error es el mismo exista o no la cuenta', async () => {
    const { enter } = await startSignIn();
    const replies = [await enter(WRONG), await enter({ email: 'nadie@correo.com' })];
    for (const { status, body, headers } of replies) {
      const request_id = headers.get('x-request-id');
      expect(status).toBe(401);
      expect(body).toStrictEqual({ error: 'invalid_credentials', request_id });
    }
  });

  it('HU-CUE-003 · un campo de más no llega a la base', async () => {
    const { enter, authCalls, unitOfWork } = await startSignIn();
    const keys = structuredClone(unitOfWork.state.keys);
    const reply = await enter({ role: 'admin' });
    expect(reply.status).toBe(400);
    expect(reply.body).toMatchObject({ error: 'validation_failed', fields: ['role'] });
    expect(authCalls()).toBe(0);
    expect(unitOfWork.state.keys).toEqual(keys);
  });

  it('HU-CUE-003 · la contraseña y el correo no quedan en ningún lado, y no se audita', async () => {
    const { enter, auth, unitOfWork, lines, reports } = await startSignIn();
    const audit = structuredClone(unitOfWork.state.audit);
    await enter();
    await enter(WRONG);
    auth.before = failing('openSession', new Error(`falló con ${form.password}`));
    await enter();
    expect(lines).toHaveLength(4);
    expect(lines.slice(1).map((line) => (JSON.parse(line) as { code: string }).code)).toEqual([
      'ok',
      'invalid_credentials',
      'internal_error',
    ]);
    const { keys, signInFailures } = unitOfWork.state;
    const written = JSON.stringify([lines, reports, keys, signInFailures]);
    for (const secret of [form.password, WRONG.password, EMAIL, 'access-']) {
      expect(written).not.toContain(secret);
    }
    expect(unitOfWork.state.audit).toEqual(audit);
  });
});
