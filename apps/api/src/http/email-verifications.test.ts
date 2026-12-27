import { describe, expect, it } from 'vitest';
import {
  KEY,
  SECOND_MS,
  lastPayload,
  logged,
  newAccount,
  start,
  wrong,
} from '../testing/email-verification-setup.ts';
import { failing, sessionOf } from '../testing/registration-setup.ts';

const HASH_LENGTH = 32;

describe('HU-CUE-002 · verificar', () => {
  it('HU-CUE-002 · código correcto: verifica, audita y responde solo lo necesario', async () => {
    const { ana, code, unitOfWork, setup } = await start();
    const reply = await ana.verify(code);
    expect(reply.status).toBe(200);
    expect(reply.text).toBe('{"emailVerified":true}');
    expect(reply.headers.get('cache-control')).toBe('no-store');
    expect(unitOfWork.state.verified).toHaveProperty(ana.accountId);
    const entry = unitOfWork.state.audit.at(-1);
    expect(entry).toMatchObject({
      action: 'email_verified',
      entityType: 'account',
      entityId: ana.accountId,
      requestId: reply.headers.get('x-request-id'),
      details: {},
    });
    expect(JSON.stringify(entry)).not.toContain('@');
    expect(logged(setup)).toEqual(['ok', 'ok']);
  });

  it('HU-CUE-002 · un rechazo guarda el intento, lleva su request_id y queda en el registro', async () => {
    const { ana, code, unitOfWork, setup } = await start();
    const reply = await ana.verify(wrong(code));
    expect(reply.status).toBe(422);
    expect(reply.body).toStrictEqual({
      error: 'code_invalid',
      request_id: reply.headers.get('x-request-id'),
      attemptsLeft: 4,
    });
    expect(unitOfWork.state.codes[ana.accountId]?.attempts).toBe(1);
    expect(unitOfWork.state.verified).toEqual({});
    expect(logged(setup)).toEqual(['ok', 'code_invalid']);
  });

  it('HU-CUE-002 · al quinto incorrecto el código deja de servir, aunque llegue el correcto', async () => {
    const { ana, code, unitOfWork } = await start();
    for (const step of [1, 2, 3, 4]) expect((await ana.verify(wrong(code, step))).status).toBe(422);
    for (const last of [wrong(code, 5), code]) {
      const reply = await ana.verify(last);
      expect(reply.status).toBe(410);
      expect(reply.body).toMatchObject({ error: 'code_attempts_exceeded' });
      expect(reply.body).not.toHaveProperty('attemptsLeft');
    }
    expect(unitOfWork.state.verified).toEqual({});
  });

  it('HU-CUE-002 · vencido, o sin ningún código: code_expired', async () => {
    const { ana, code, unitOfWork } = await start();
    unitOfWork.now += 600 * SECOND_MS;
    const expired = await ana.verify(code);
    expect(expired.status).toBe(410);
    expect(expired.body).toMatchObject({ error: 'code_expired' });
    unitOfWork.state.codes = {};
    expect((await ana.verify(code)).body).toMatchObject({ error: 'code_expired' });
  });

  it('HU-CUE-002 · con el correo ya verificado, los dos comandos dicen lo mismo', async () => {
    const { ana, code, unitOfWork } = await start();
    await ana.verify(code);
    unitOfWork.now += 61 * SECOND_MS;
    for (const reply of [await ana.verify(code), await ana.requestCode()]) {
      expect(reply.status).toBe(409);
      expect(reply.body).toMatchObject({ error: 'email_already_verified' });
    }
    expect(unitOfWork.state.events).toHaveLength(1);
  });
});

describe('HU-CUE-002 · pedir un código', () => {
  it('HU-CUE-002 · el registro genera el primero: huella guardada y código cifrado', async () => {
    const { ana, code, unitOfWork, setup } = await start({ locale: 'pt' });
    const stored = unitOfWork.state.codes[ana.accountId];
    expect(code).toMatch(/^\d{6}$/);
    expect(stored?.hash).toHaveLength(HASH_LENGTH);
    expect(lastPayload(setup)).toStrictEqual({
      accountId: ana.accountId,
      email: 'ana.perez@gmail.com',
      locale: 'pt',
      codeId: stored?.id,
      sealedCode: expect.any(String) as unknown,
      expiresAt: stored?.expiresAt.toISOString(),
    });
    expect(JSON.stringify(unitOfWork.state.events)).not.toContain(`"${code}"`);
  });

  it('HU-CUE-002 · uno nuevo anula el anterior, sin intentos y en el idioma de la cuenta', async () => {
    const { ana, code, unitOfWork, setup } = await start({ locale: 'pt' });
    await ana.verify(wrong(code));
    unitOfWork.now += 60 * SECOND_MS;
    const reply = await ana.requestCode();
    expect([reply.status, reply.text]).toEqual([202, '{}']);
    expect(reply.headers.get('cache-control')).toBe('no-store');
    expect(lastPayload(setup)).toMatchObject({ locale: 'pt', email: 'ana.perez@gmail.com' });
    expect(unitOfWork.state.codes[ana.accountId]).toMatchObject({
      attempts: 0,
      createdAt: new Date(unitOfWork.now),
    });
    expect((await ana.verify(await ana.sentCode())).status).toBe(200);
  });

  it('HU-CUE-002 · antes de 60 s no envía ni gasta el cupo, y la misma llave sirve después', async () => {
    const { ana, unitOfWork } = await start();
    unitOfWork.now += 59 * SECOND_MS;
    const reply = await ana.requestCode(KEY);
    expect(reply.status).toBe(429);
    expect(reply.body).toMatchObject({ error: 'resend_too_soon', retryAfter: 1 });
    expect(unitOfWork.state.events).toHaveLength(1);
    unitOfWork.now += SECOND_MS;
    for (let count = 1; count <= 5; count += 1) {
      expect((await ana.requestCode(count === 1 ? KEY : undefined)).status).toBe(202);
      unitOfWork.now += 61 * SECOND_MS;
    }
    const sixth = await ana.requestCode();
    expect(sixth.status).toBe(429);
    expect(sixth.body).toMatchObject({ error: 'rate_limited', retryAfter: 3600 - 5 * 61 });
    expect(unitOfWork.state.events).toHaveLength(6);
  });

  it('HU-CUE-002 · Hasta 10 códigos nuevos por día', async () => {
    const { ana, unitOfWork } = await start();
    unitOfWork.now += 60 * SECOND_MS;
    const first = unitOfWork.now;
    for (let count = 1; count <= 10; count += 1) {
      expect((await ana.requestCode()).status).toBe(202);
      // Uno cada 15 min: nunca más de 4 por hora.
      unitOfWork.now += 15 * 60 * SECOND_MS;
    }
    const eleventh = await ana.requestCode();
    expect(eleventh.status).toBe(429);
    expect(eleventh.body).toMatchObject({
      error: 'rate_limited',
      retryAfter: 86_400 - 10 * 15 * 60,
    });
    unitOfWork.now = first + 86_399 * SECOND_MS;
    expect((await ana.requestCode()).body).toMatchObject({ error: 'rate_limited', retryAfter: 1 });
    expect(unitOfWork.state.events).toHaveLength(11);
    unitOfWork.now += SECOND_MS;
    expect((await ana.requestCode()).status).toBe(202);
    // Solo salió el más antiguo: el siguiente espera al segundo.
    unitOfWork.now += 60 * SECOND_MS;
    expect((await ana.requestCode()).body).toMatchObject({ retryAfter: 14 * 60 });
  });

  it('HU-CUE-002 · dos pedidos a la vez envían un solo código', async () => {
    const { ana, unitOfWork } = await start();
    unitOfWork.now += 61 * SECOND_MS;
    const replies = await Promise.all([ana.requestCode(), ana.requestCode()]);
    expect(replies.map(({ status }) => status).toSorted()).toEqual([202, 429]);
    expect(unitOfWork.state.events).toHaveLength(2);
  });
});

describe('HU-CUE-002 · quién puede', () => {
  const PATHS = ['/email-verifications', '/email-verification-codes'];

  it.each(PATHS)('HU-CUE-002 · %s es solo de clientas', async (path) => {
    const { post, unitOfWork, setup } = await start();
    const keys = structuredClone(unitOfWork.state.keys);
    for (const role of ['employee', 'admin']) {
      const reply = await post(path, {}, { headers: sessionOf('otra', role) });
      expect(reply.status).toBe(403);
      expect(reply.body).toMatchObject({ error: 'forbidden' });
    }
    expect((await post(path, {})).status).toBe(401);
    expect(unitOfWork.state.keys).toEqual(keys);
    expect(logged(setup).slice(1)).toEqual(['forbidden', 'forbidden', 'unauthorized']);
  });

  it.each(PATHS)('HU-CUE-002 · %s rechaza un cuerpo con otros campos o enorme', async (path) => {
    const { post, ana } = await start();
    const headers = sessionOf(ana.accountId);
    const code = path === PATHS[0] ? { code: '123456' } : {};
    const extra = await post(path, { ...code, accountId: 'otra' }, { headers, key: 'x' });
    expect(extra.status).toBe(400);
    expect(extra.body).toMatchObject({ fields: ['accountId', 'idempotencyKey'] });
    const huge = await post(path, { ...code, extra: 'x'.repeat(17_000) }, { headers });
    expect(huge.status).toBe(413);
  });

  it('HU-CUE-002 · límite general de 60 por minuto por usuaria, sumando los dos comandos', async () => {
    const { ana, code } = await start();
    for (let count = 1; count <= 30; count += 1) {
      await ana.verify(code);
      await ana.requestCode();
    }
    const reply = await ana.verify(code);
    expect(reply.status).toBe(429);
    expect(reply.body).toMatchObject({ error: 'rate_limited', retryAfter: 60 });
  });

  it('HU-CUE-002 · límite general de 120 por minuto por IP, aunque cambie la usuaria', async () => {
    const { post, setup } = await start();
    const send = (accountId: string) =>
      post(
        '/email-verification-codes',
        {},
        {
          headers: { ...sessionOf(accountId), 'CF-Connecting-IP': '10.9.9.9' },
        },
      );
    const accounts = [
      await newAccount(setup, { email: 'a@correo.com' }),
      await newAccount(setup, { email: 'b@correo.com' }),
      await newAccount(setup, { email: 'c@correo.com' }),
    ] as const;
    for (let count = 0; count < 120; count += 1) {
      const reply = await send(accounts[count < 60 ? 0 : 1].accountId);
      expect(reply.body).toMatchObject({ error: 'resend_too_soon' });
    }
    expect((await send(accounts[2].accountId)).body).toMatchObject({ error: 'rate_limited' });
  });

  it('HU-CUE-002 · los registros y las fallas no llevan el código ni el correo', async () => {
    const { ana, code, unitOfWork, lines, reports } = await start();
    await ana.verify(wrong(code));
    unitOfWork.before = failing('markVerified', new Error(`falló ${code} ana.perez@gmail.com`), 1);
    const failed = await ana.verify(code);
    expect(failed.status).toBe(500);
    await ana.verify(code);
    expect(lines).toHaveLength(4);
    const { keys, audit } = unitOfWork.state;
    // Sin fechas ni identificadores: ahí pueden salir 6 dígitos por azar.
    const requests = lines.map((line) => ({ ...(JSON.parse(line) as object), request_id: '' }));
    const failures = reports.map(({ failures: found }) => found);
    const written = JSON.stringify([requests, failures, audit.map(({ details }) => details)]);
    for (const secret of [code, wrong(code), '@']) expect(written).not.toContain(secret);
    expect(JSON.stringify(keys)).not.toContain('emailVerified');
  });
});
