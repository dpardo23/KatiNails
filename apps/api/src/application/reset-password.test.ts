import { describe, expect, it } from 'vitest';
import { ServiceError } from '../errors.ts';
import { KEY, lastPayload, SECOND_MS, wrong } from '../testing/email-verification-setup.ts';
import { createSecrets } from '../secrets.ts';
import { failing, form, SECRET_KEY } from '../testing/registration-setup.ts';
import { EMAIL, NEW_PASSWORD, startReset, UNKNOWN_EMAIL } from '../testing/password-reset-setup.ts';
import { REQUEST_RESET_COMMAND } from './reset-password.ts';

const MINUTE_MS = 60 * SECOND_MS;
const HOUR_SECONDS = 3600;
/** Con cuenta y sin cuenta. */
const EMAILS = [EMAIL, UNKNOWN_EMAIL];
const CHANGED = { status: 200, text: '{"passwordChanged":true}' };
type Reply = Awaited<ReturnType<Awaited<ReturnType<typeof startReset>>['confirm']>>;

/** El estado y el cuerpo, sin el número de solicitud. */
const summary = ({ status, body }: Reply) => ({
  status,
  ...(body as object),
  request_id: undefined,
});

/** Envía cada solicitud desde la conexión que se indica. */
async function startWithIps() {
  const setup = await startReset();
  const send = (ip: string, path: string, body: object) => {
    const key = crypto.randomUUID();
    const headers = { 'CF-Connecting-IP': ip };
    return setup.post(path, { turnstileToken: key, ...body }, { key, headers });
  };
  const requestFrom = (ip: string, email: string) => send(ip, '/password-resets', { email });
  /** Rechaza sin emitir un código ni gastar otro contador que el previo al captcha. */
  const expectLimited = async (ip: string, email: string, retryAfter: number) => {
    const tries = await createSecrets(SECRET_KEY).bucket(REQUEST_RESET_COMMAND, 'ip_attempts', ip);
    const spent = () => {
      const { events, resetCodes, resetDecoys, hits } = setup.unitOfWork.state;
      return structuredClone([events, resetCodes, resetDecoys, { ...hits, [tries]: [] }]);
    };
    const before = spent();
    const reply = await requestFrom(ip, email);
    expect(reply).toMatchObject({ status: 429, body: { error: 'rate_limited', retryAfter } });
    expect(spent()).toEqual(before);
  };
  return { ...setup, send, requestFrom, expectLimited };
}

describe('HU-CUE-006 · pedir el código', () => {
  it('HU-CUE-006 · con cuenta: guarda la huella y pide el envío en su idioma', async () => {
    const { request, unitOfWork, accountId, setup } = await startReset();
    const [account] = unitOfWork.state.accounts;
    if (account) account.form.locale = 'pt';
    const reply = await request(' Ana.Perez@GMAIL.com ');
    expect([reply.status, reply.text]).toEqual([202, '{}']);
    const stored = unitOfWork.state.resetCodes[accountId];
    expect(stored?.hash).toHaveLength(32);
    expect(unitOfWork.state.events.at(-1)?.event).toBe('password_reset_requested');
    expect(lastPayload(setup)).toStrictEqual({
      accountId,
      email: EMAIL,
      locale: 'pt',
      codeId: stored?.id,
      sealedCode: expect.any(String) as unknown,
      expiresAt: stored?.expiresAt.toISOString(),
    });
    expect(unitOfWork.state.resetDecoys).toEqual({});
  });

  it('HU-CUE-006 · sin cuenta: responde igual, no envía nada y no guarda el correo', async () => {
    const { request, unitOfWork } = await startReset();
    const events = unitOfWork.state.events.length;
    const reply = await request(UNKNOWN_EMAIL);
    expect([reply.status, reply.text]).toEqual([202, '{}']);
    expect(unitOfWork.state.events).toHaveLength(events);
    expect(Object.values(unitOfWork.state.resetDecoys)).toEqual([
      { attempts: 0, expiresAt: new Date(unitOfWork.now + 10 * MINUTE_MS) },
    ]);
    expect(JSON.stringify(unitOfWork.state)).not.toContain(UNKNOWN_EMAIL);
  });

  it.each(EMAILS)('HU-CUE-006 · 60 s entre códigos y 5 por hora: %s', async (email) => {
    const { request, unitOfWork } = await startReset();
    expect((await request(email)).status).toBe(202);
    unitOfWork.now += 59 * SECOND_MS;
    const early = await request(email, KEY);
    expect(early.status).toBe(429);
    expect(early.body).toMatchObject({ error: 'resend_too_soon', retryAfter: 1 });
    // El rechazo no gasta nada: la misma llave sirve después.
    unitOfWork.now += SECOND_MS;
    expect((await request(email, KEY)).status).toBe(202);
    for (let count = 3; count <= 5; count += 1) {
      unitOfWork.now += MINUTE_MS;
      expect((await request(email)).status).toBe(202);
    }
    unitOfWork.now += MINUTE_MS;
    const sixth = await request(email);
    expect(sixth.status).toBe(429);
    expect(sixth.body).toMatchObject({ error: 'rate_limited', retryAfter: 3600 - 5 * 60 });
  });

  it.each(EMAILS)('HU-CUE-006 · cada 24 h, 10 por conexión y 30 en total: %s', async (email) => {
    const { requestFrom, expectLimited, unitOfWork } = await startWithIps();
    for (const turn of [1, 2, 3]) {
      for (let count = 1; count <= 10; count += 1) {
        expect((await requestFrom(`10.9.9.${String(turn)}`, email)).status).toBe(202);
        unitOfWork.now += 12 * MINUTE_MS;
      }
      // Cada vuelta dura 2 horas.
      await expectLimited('10.9.9.1', email, (24 - 2 * turn) * HOUR_SECONDS);
    }
    await expectLimited('10.9.9.4', email, 18 * HOUR_SECONDS);
  });

  it('HU-CUE-006 · 20 códigos cada 24 h por conexión, con cualquier correo', async () => {
    const { requestFrom, expectLimited } = await startWithIps();
    for (let count = 1; count <= 20; count += 1) {
      expect((await requestFrom('10.9.9.1', `nadie${String(count)}@correo.com`)).status).toBe(202);
    }
    for (const email of EMAILS) {
      await expectLimited('10.9.9.1', email, 24 * HOUR_SECONDS);
      expect((await requestFrom('10.9.9.2', email)).status).toBe(202);
    }
  });

  it('HU-CUE-006 · borra los intentos vencidos de otros correos sin cuenta', async () => {
    const { request, unitOfWork } = await startReset();
    unitOfWork.state.resetDecoys = {
      old: { attempts: 5, expiresAt: new Date(unitOfWork.now) },
      recent: { attempts: 5, expiresAt: new Date(unitOfWork.now + 1) },
    };
    await request(UNKNOWN_EMAIL);
    expect(unitOfWork.state.resetDecoys).not.toHaveProperty('old');
    expect(unitOfWork.state.resetDecoys).toHaveProperty('recent');
  });

  it('HU-CUE-006 · tope de 30 por hora por IP, aparte en cada comando y antes del captcha', async () => {
    const { send, requestFrom, captcha } = await startWithIps();
    const request = (count: number) => requestFrom('10.9.9.9', `nadie${String(count)}@correo.com`);
    const { calls } = captcha;
    // Desde el 21 rechaza el tope del día, que va después del captcha.
    for (let count = 1; count <= 30; count += 1) {
      expect((await request(count)).status).toBe(count <= 20 ? 202 : 429);
    }
    expect(captcha.calls).toBe(calls + 30);
    expect((await request(31)).body).toMatchObject({ error: 'rate_limited' });
    expect(captcha.calls).toBe(calls + 30);
    const body = { email: EMAIL, code: '123456', password: NEW_PASSWORD };
    expect((await send('10.9.9.9', '/password-resets/confirm', body)).status).toBe(410);
  });
});

describe('HU-CUE-006 · confirmar sin revelar si la cuenta existe', () => {
  it('HU-CUE-006 · la secuencia completa es igual con y sin cuenta', async () => {
    const sequence = async (email: string) => {
      const { request, confirm, unitOfWork, askCode } = await startReset();
      const replies: Reply[] = [];
      const send = async (step: number) => {
        replies.push(await confirm({ email, code: wrong(code, step) }));
      };
      // Con el mismo código equivocado para las dos: el correcto solo lo tiene la cuenta.
      const code = await askCode();
      if (email !== EMAIL) await request(email);
      for (const step of [1, 2, 3, 4, 5, 6]) await send(step);
      unitOfWork.now += 10 * MINUTE_MS;
      await send(7);
      await request(email);
      await send(8);
      return replies.map(summary);
    };
    const replies = await sequence(EMAIL);
    const request_id = undefined;
    const invalid = (attemptsLeft: number) => ({
      status: 422,
      error: 'code_invalid',
      attemptsLeft,
      request_id,
    });
    const exceeded = { status: 410, error: 'code_attempts_exceeded', request_id };
    expect(replies).toEqual([
      ...[4, 3, 2, 1].map(invalid),
      exceeded,
      exceeded,
      { status: 410, error: 'code_expired', request_id },
      invalid(4),
    ]);
    expect(await sequence(UNKNOWN_EMAIL)).toEqual(replies);
  });

  it('HU-CUE-006 · sin haber pedido un código: code_expired en los dos', async () => {
    const { confirm } = await startReset();
    for (const email of EMAILS) {
      const reply = await confirm({ email, code: '123456' });
      expect(summary(reply)).toMatchObject({ status: 410, error: 'code_expired' });
    }
  });

  it('HU-CUE-006 · el nombre y el celular se comparan solo con el código correcto', async () => {
    const { confirm, askCode, unitOfWork, password, attempts } = await startReset();
    unitOfWork.details = { phone: '+59171930582' };
    const code = await askCode();
    const personal = ['tarde de lluvia con Rojas', 'tarde de lluvia 71930582 azul'];
    for (const [index, value] of personal.entries()) {
      const wrongCode = await confirm({ code: wrong(code), password: value });
      expect(wrongCode.body).toMatchObject({ error: 'code_invalid', attemptsLeft: 4 - index });
    }
    for (const value of personal) {
      const reply = await confirm({ code, password: value });
      expect(reply.status).toBe(400);
      expect(reply.body).toMatchObject({ error: 'validation_failed', fields: ['password'] });
    }
    // El código sigue sirviendo y no sumó intentos.
    expect(attempts()).toBe(2);
    expect(password()).toBe(form.password);
    expect(await confirm({ code })).toMatchObject(CHANGED);
  });
});

describe('HU-CUE-006 · cambiar la contraseña', () => {
  it('HU-CUE-006 · con el código correcto la cambia y no toca nada más de la cuenta', async () => {
    const { confirm, askCode, password, unitOfWork } = await startReset();
    const audit = structuredClone(unitOfWork.state.audit);
    const reply = await confirm({ code: await askCode() });
    expect(reply).toMatchObject(CHANGED);
    expect(reply.headers.get('cache-control')).toBe('no-store');
    expect(password()).toBe(NEW_PASSWORD);
    expect(unitOfWork.state.verified).toEqual({});
    // El cambio de una clienta no se audita.
    expect(unitOfWork.state.audit).toEqual(audit);
  });

  it.each(['employee', 'admin'] as const)(
    'HU-CUE-006 · el cambio del personal queda en la auditoría: %s',
    async (role) => {
      const { confirm, askCode, unitOfWork, accountId } = await startReset();
      unitOfWork.details = { role };
      const reply = await confirm({ code: await askCode() });
      expect(unitOfWork.state.audit.at(-1)).toMatchObject({
        action: 'password_changed',
        entityType: 'account',
        entityId: accountId,
        requestId: reply.headers.get('x-request-id'),
        details: {},
      });
    },
  );

  it('HU-CUE-006 · dos confirmaciones a la vez: una sola cambia la contraseña', async () => {
    const { confirm, askCode, password } = await startReset();
    const code = await askCode();
    const passwords = [NEW_PASSWORD, 'lluvia de junio en el puerto'];
    const replies = await Promise.all(passwords.map((value) => confirm({ code, password: value })));
    expect(replies.map(({ status }) => status).toSorted()).toEqual([200, 410]);
    expect(password()).toBe(passwords[replies.findIndex(({ status }) => status === 200)]);
  });

  it('HU-CUE-006 · el intento se conserva, y repetir la llave no suma otro', async () => {
    const { confirm, askCode, attempts } = await startReset();
    const code = wrong(await askCode());
    const first = await confirm({ code }, KEY);
    expect((await confirm({ code }, KEY)).text).toBe(first.text);
    expect(attempts()).toBe(1);
  });

  it('HU-CUE-006 · la misma llave no repite el cambio, tampoco después de 5 min', async () => {
    const { confirm, askCode, password, unitOfWork, auth, accountId } = await startReset();
    const code = await askCode();
    await confirm({ code }, KEY);
    await auth.changePassword(accountId, 'otra puesta después');
    unitOfWork.now += 6 * MINUTE_MS;
    expect(await confirm({ code }, KEY)).toMatchObject(CHANGED);
    expect(password()).toBe('otra puesta después');
  });

  it('HU-CUE-006 · si Auth falla, el código ya no sirve y se pide otro', async () => {
    const { confirm, askCode, auth, password, unitOfWork, failures } = await startReset();
    unitOfWork.state.signInFailures = {
      [failures]: { failures: 6, lastFailedAt: new Date(unitOfWork.now) },
    };
    const code = await askCode();
    auth.before = failing('changePassword', new ServiceError('auth', 'change_password:500'), 1);
    const reply = await confirm({ code });
    expect([reply.status, reply.body]).toMatchObject([500, { error: 'internal_error' }]);
    expect(password()).toBe(form.password);
    expect(unitOfWork.state.signInFailures).toHaveProperty(failures);
    expect((await confirm({ code })).body).toMatchObject({ error: 'code_expired' });
    unitOfWork.now += MINUTE_MS;
    expect(await confirm({ code: await askCode() })).toMatchObject(CHANGED);
  });

  it('HU-CUE-006 · vuelve a cero los fallos de ese correo, y solo esos', async () => {
    const { confirm, askCode, unitOfWork, failures } = await startReset();
    const counter = { failures: 6, lastFailedAt: new Date(unitOfWork.now) };
    unitOfWork.state.signInFailures = { [failures]: counter, otra: counter };
    const code = await askCode();
    await confirm({ code: wrong(code) });
    expect(unitOfWork.state.signInFailures).toHaveProperty(failures);
    await confirm({ code });
    expect(unitOfWork.state.signInFailures).toEqual({ otra: counter });
  });

  it('HU-CUE-006 · con un captcha inválido no se mira el código', async () => {
    const { confirm, request, askCode, captcha, attempts, unitOfWork } = await startReset();
    const code = await askCode();
    const events = unitOfWork.state.events.length;
    captcha.verify = () => Promise.resolve(false);
    unitOfWork.now += MINUTE_MS;
    for (const reply of [await confirm({ code: wrong(code) }), await request()]) {
      expect(reply.status).toBe(400);
      expect(reply.body).toMatchObject({ error: 'captcha_failed' });
    }
    expect(attempts()).toBe(0);
    expect(unitOfWork.state.events).toHaveLength(events);
  });

  it('HU-CUE-006 · ni la contraseña, ni el código, ni el correo quedan en claro', async () => {
    const { confirm, askCode, unitOfWork, auth, lines, reports } = await startReset();
    unitOfWork.details = { role: 'employee', phone: '+59171930582' };
    const code = await askCode();
    await confirm({ code: wrong(code) });
    auth.before = failing('changePassword', new Error(`falló ${NEW_PASSWORD} ${code} ${EMAIL}`), 1);
    await confirm({ code });
    unitOfWork.now += MINUTE_MS;
    const second = await askCode();
    await confirm({ code: second });
    const { keys, audit, signInFailures } = unitOfWork.state;
    const responses = Object.values(keys).map(({ response }) => response);
    const written = JSON.stringify([lines, reports, audit, signInFailures, responses]);
    for (const secret of [NEW_PASSWORD, EMAIL, '71930582', form.lastNames]) {
      expect(written).not.toContain(secret);
    }
    for (const value of [code, second]) expect(written).not.toMatch(new RegExp(`\\b${value}\\b`));
  });
});
