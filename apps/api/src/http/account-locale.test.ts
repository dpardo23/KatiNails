import { describe, expect, it } from 'vitest';
import { KEY, logged, newAccount } from '../testing/email-verification-setup.ts';
import { failing, sessionOf, setUp } from '../testing/registration-setup.ts';

async function start(aal = 'aal2') {
  const setup = setUp({
    sessions: {
      verify: (token) => {
        const [userRole, userId = ''] = token.split(':');
        return Promise.resolve({ userId, userRole, aal });
      },
    },
  });
  const { accountId } = await newAccount(setup);
  const save = (body: unknown, { key, role }: { key?: string; role?: string } = {}) =>
    setup.post('/account/locale', body, {
      method: 'PUT',
      headers: sessionOf(accountId, role),
      ...(key && { key }),
    });
  const savedLocale = () => setup.unitOfWork.state.accounts[0]?.form.locale;
  return { ...setup, setup, save, savedLocale };
}

describe('HU-GEN-007 · guardar el idioma', () => {
  it('HU-GEN-007 · guarda y responde solo el idioma, sin auditoría ni avisos', async () => {
    const { save, savedLocale, unitOfWork, setup } = await start('aal1');
    const { audit, events } = structuredClone(unitOfWork.state);
    const reply = await save({ locale: 'en' });
    expect([reply.status, reply.text]).toEqual([200, '{"locale":"en"}']);
    expect(savedLocale()).toBe('en');
    expect(unitOfWork.state).toMatchObject({ audit, events });
    expect(logged(setup)).toEqual(['ok', 'ok']);
  });

  it.each(['employee', 'admin'])('HU-GEN-007 · %s guarda solo con aal2', async (role) => {
    const verified = await start('aal2');
    expect((await verified.save({ locale: 'pt' }, { role })).status).toBe(200);
    expect(verified.savedLocale()).toBe('pt');

    const unverified = await start('aal1');
    const reply = await unverified.save({ locale: 'pt' }, { role });
    expect(reply.status).toBe(403);
    expect(reply.body).toMatchObject({ error: 'mfa_required' });
    expect(unverified.savedLocale()).toBe('es');
  });

  it('HU-GEN-007 · sin sesión, o con la cuenta en el cuerpo, no guarda', async () => {
    const { post, save, savedLocale } = await start();
    const anonymous = await post('/account/locale', { locale: 'en' }, { method: 'PUT' });
    expect(anonymous.status).toBe(401);
    const extra = await save({ locale: 'en', userId: 'otra' });
    expect(extra.status).toBe(400);
    expect(extra.body).toMatchObject({ error: 'validation_failed', fields: ['userId'] });
    expect(savedLocale()).toBe('es');
  });

  it('HU-GEN-007 · un reintento con la misma llave no vuelve a guardar', async () => {
    const { save, savedLocale } = await start();
    const first = await save({ locale: 'en' }, { key: KEY });
    await save({ locale: 'pt' });
    expect((await save({ locale: 'en' }, { key: KEY })).text).toBe(first.text);
    expect(savedLocale()).toBe('pt');
  });

  it('HU-CUE-020 · una cuenta sin perfil recibe forbidden, y la misma llave sirve al completarla', async () => {
    const { save, savedLocale, unitOfWork } = await start();
    const { accounts } = unitOfWork.state;
    unitOfWork.state.accounts = [];
    const reply = await save({ locale: 'en' }, { key: KEY });
    expect(reply.status).toBe(403);
    expect(reply.body).toMatchObject({ error: 'forbidden' });

    unitOfWork.state.accounts = accounts;
    expect((await save({ locale: 'en' }, { key: KEY })).status).toBe(200);
    expect(savedLocale()).toBe('en');
  });

  it('HU-GEN-007 · si falla al completar la llave, el idioma no cambia', async () => {
    const { save, savedLocale, unitOfWork } = await start();
    unitOfWork.before = failing('complete', new Error('sin base'), 1);
    expect((await save({ locale: 'en' }, { key: KEY })).status).toBe(500);
    expect(savedLocale()).toBe('es');
    expect((await save({ locale: 'en' }, { key: KEY })).status).toBe(200);
  });
});
