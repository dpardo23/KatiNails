import { describe, expect, it } from 'vitest';
import { ServiceError } from '../errors.ts';
import { KEY, SECOND_MS } from '../testing/email-verification-setup.ts';
import { failing } from '../testing/registration-setup.ts';
import { EMAIL, IP, startSignIn, WRONG } from '../testing/sign-in-setup.ts';

const OTHER_IP = '10.2.2.2';
const OTHER_EMAIL = { email: 'nadie@correo.com' };
const MINUTE_MS = 60 * SECOND_MS;
const internal = { error: 'internal_error' };
const invalidCredentials = { error: 'invalid_credentials' };

describe('HU-CUE-003 · contadores de intentos fallidos', () => {
  it('HU-CUE-003 · un fallo suma en la IP y en el correo', async () => {
    const { enter, counters, failed } = await startSignIn();
    expect((await enter(WRONG)).body).toMatchObject(invalidCredentials);
    await enter(WRONG);
    expect(counters()).toEqual({ ip: failed(2, 0), email: failed(2, 0) });
  });

  it('HU-CUE-003 · Entrar bien no borra los fallos de la IP', async () => {
    const { enter, counters, failed, setCounters } = await startSignIn();
    const before = failed(5, 31);
    setCounters({ ip: before });
    expect((await enter()).status).toBe(201);
    expect(counters()).toEqual({ ip: before, email: undefined });
    await enter(WRONG);
    expect(counters().ip).toEqual(failed(6, 0));
  });

  it('HU-CUE-003 · entrar bien borra el contador del correo y no crea el de la IP', async () => {
    const { enter, unitOfWork, setCounters, failed } = await startSignIn();
    setCounters({ email: failed(4, 10) });
    expect((await enter()).status).toBe(201);
    expect(unitOfWork.state.signInFailures).toEqual({});
  });

  it.each([
    ['la IP', { ip: 60, email: 30 }, 60],
    ['el correo', { ip: 30, email: 60 }, 60],
  ])('HU-CUE-003 · vale la espera mayor: %s', async (_case, waits, retryAfter) => {
    const { enter, counters, failed, setCounters, authCalls } = await startSignIn();
    const failuresFor = (wait: number) => failed(wait === 60 ? 6 : 5, 0);
    const before = { ip: failuresFor(waits.ip), email: failuresFor(waits.email) };
    setCounters(before);
    const reply = await enter();
    expect(reply.status).toBe(429);
    expect(reply.body).toMatchObject({ error: 'rate_limited', retryAfter });
    expect(authCalls()).toBe(0);
    expect(counters()).toEqual(before);
  });

  it('HU-CUE-003 · a la vez y con 4 fallos, una sola solicitud llega a Auth', async () => {
    const { enter, failed, setCounters, authCalls } = await startSignIn();
    setCounters({ email: failed(4, 1) });
    const replies = await Promise.all(
      Array.from({ length: 8 }, (_, index) => enter(WRONG, { ip: `10.3.0.${String(index)}` })),
    );
    expect(authCalls()).toBe(1);
    expect(replies.map(({ status }) => status).toSorted()).toEqual([
      401, 429, 429, 429, 429, 429, 429, 429,
    ]);
  });

  it('HU-CUE-003 · cada intento borra los contadores de más de 1 h', async () => {
    const { enter, unitOfWork, failed } = await startSignIn();
    unitOfWork.state.signInFailures = { old: failed(9, 3600), recent: failed(9, 3599) };
    await enter(WRONG);
    expect(unitOfWork.state.signInFailures).not.toHaveProperty('old');
    expect(unitOfWork.state.signInFailures).toHaveProperty('recent');
  });

  it('HU-CUE-003 · un captcha inválido no cuenta como fallo', async () => {
    const { enter, captcha, unitOfWork, authCalls } = await startSignIn();
    captcha.verify = () => Promise.resolve(false);
    expect((await enter()).body).toMatchObject({ error: 'captcha_failed' });
    expect(unitOfWork.state.signInFailures).toEqual({});
    expect(authCalls()).toBe(0);
  });

  it('HU-CUE-003 · no usa el límite de los comandos públicos', async () => {
    const { enter, unitOfWork } = await startSignIn();
    const hits = structuredClone(unitOfWork.state.hits);
    for (let count = 1; count <= 31; count += 1) expect((await enter()).status).toBe(201);
    // Los contadores de antes siguen igual: solo se agrega el de este comando.
    expect(unitOfWork.state.hits).toMatchObject(hits);
    expect(Object.keys(unitOfWork.state.hits)).toHaveLength(Object.keys(hits).length + 1);
  });

  it('HU-CUE-003 · hasta 120 solicitudes por minuto desde una IP', async () => {
    const { enter, unitOfWork, captcha, authCalls } = await startSignIn();
    for (let count = 1; count <= 120; count += 1) expect((await enter()).status).toBe(201);
    const { calls } = captcha;

    const rejected = await enter();
    expect(rejected.status).toBe(429);
    expect(rejected.body).toMatchObject({ error: 'rate_limited', retryAfter: 60 });
    expect([captcha.calls, authCalls()]).toEqual([calls, 120]);

    expect((await enter({}, { ip: OTHER_IP })).status).toBe(201);
    unitOfWork.now += MINUTE_MS;
    expect((await enter()).status).toBe(201);
  });
});

describe('HU-CUE-003 · deshacer el intento', () => {
  it.each([
    ['Auth responde 429', 'sign_in:429'],
    ['Auth responde 500', 'sign_in:500'],
    ['Auth no responde', 'unreachable'],
    ['Auth responde algo raro', 'invalid_session:200'],
  ])('HU-CUE-003 · %s: no es una contraseña incorrecta', async (_case, reason) => {
    const { enter, auth, counters, failed, setCounters, reports } = await startSignIn();
    const before = { ip: failed(5, 40), email: failed(3, 50) };
    setCounters(before);
    auth.before = failing('openSession', new ServiceError('auth', reason));
    const reply = await enter();
    expect(reply.status).toBe(500);
    expect(reply.body).toMatchObject(internal);
    expect(counters()).toEqual(before);
    expect(reports[0]?.failures).toMatchObject([{ stage: 'request', code: `auth:${reason}` }]);
  });

  it.each(['isEmailVerified', 'saveResource', 'complete'])(
    'HU-CUE-003 · si falla la base en "%s", los contadores quedan como estaban',
    async (operation) => {
      const { enter, unitOfWork, counters, failed, setCounters } = await startSignIn();
      const before = { ip: failed(2, 40), email: failed(4, 50) };
      setCounters(before);
      unitOfWork.before = failing(operation, new Error('sin base'), 1);
      expect((await enter({}, { key: KEY })).body).toMatchObject(internal);
      expect(counters()).toEqual(before);
      // La llave queda libre: el mismo envío entra.
      expect((await enter({}, { key: KEY })).status).toBe(201);
    },
  );

  it('HU-CUE-003 · sin contadores previos, no deja ninguno', async () => {
    const { enter, auth, unitOfWork } = await startSignIn();
    auth.before = failing('openSession', new ServiceError('auth', 'sign_in:500'));
    await enter();
    expect(unitOfWork.state.signInFailures).toEqual({});
  });

  it('HU-CUE-003 · quien perdió la llave no recibe la sesión ni deja un fallo', async () => {
    const { enter, auth, unitOfWork } = await startSignIn();
    auth.before = () => {
      const row = unitOfWork.state.keys[KEY];
      if (row) row.lease = 'de otra solicitud';
    };
    expect((await enter({}, { key: KEY })).body).toMatchObject(internal);
    expect(unitOfWork.state.signInFailures).toEqual({});
  });

  it('HU-CUE-003 · si deshacer falla, queda en el registro y no tapa el error original', async () => {
    const { enter, auth, unitOfWork, counters, failed, reports } = await startSignIn();
    auth.before = () => {
      unitOfWork.before = failing('lockFailures', new Error('sin base'));
      throw new ServiceError('auth', 'sign_in:500');
    };
    expect((await enter()).body).toMatchObject(internal);
    expect(counters()).toEqual({ ip: failed(1, 0), email: failed(1, 0) });
    expect(reports[0]?.failures).toMatchObject([
      { stage: 'undo_sign_in_failure' },
      { stage: 'request', code: 'auth:sign_in:500' },
    ]);
  });
});

describe('HU-CUE-003 · deshacer con otros intentos en medio', () => {
  /** `interrupt` corre algo mientras Auth atiende el primer intento, que después falla con `end`. */
  async function startInterrupted(end?: Error) {
    const setup = await startSignIn();
    const openSession = setup.auth.openSession.bind(setup.auth);
    const interrupt = (action: () => Promise<unknown>) => {
      setup.auth.openSession = async (credentials) => {
        setup.auth.openSession = openSession;
        setup.unitOfWork.now += SECOND_MS;
        await action();
        if (end) throw end;
        return openSession(credentials);
      };
    };
    return { ...setup, interrupt };
  }
  const authFailure = new ServiceError('auth', 'sign_in:500');

  it('HU-CUE-003 · entra bien y otro falló después en la IP: resta uno y conserva la hora', async () => {
    const { enter, counters, failed, setCounters, interrupt } = await startInterrupted();
    setCounters({ ip: failed(2, 60) });
    interrupt(() => enter({ ...WRONG, ...OTHER_EMAIL }));
    expect((await enter()).status).toBe(201);
    expect(counters()).toEqual({ ip: failed(3, 0), email: undefined });
  });

  it('HU-CUE-003 · Auth falla y otro falló después: el fallo del otro se conserva', async () => {
    const { enter, counters, failed, interrupt } = await startInterrupted(authFailure);
    interrupt(() => enter(WRONG));
    expect((await enter()).status).toBe(500);
    expect(counters()).toEqual({ ip: failed(1, 0), email: failed(1, 0) });
  });

  it('HU-CUE-003 · dos que entran bien a la vez no dejan ningún fallo', async () => {
    const { enter, unitOfWork, interrupt } = await startInterrupted();
    interrupt(() => enter());
    expect((await enter()).status).toBe(201);
    expect(unitOfWork.state.signInFailures).toEqual({});
  });

  it('HU-CUE-003 · deshacer dos intentos cruzados no revive ninguno', async () => {
    const setup = await startSignIn();
    const { enter, auth, unitOfWork, counters, failed, setCounters } = setup;
    setCounters({ ip: failed(1, 60) });
    // Tres intentos cuentan 2, 3 y 4 en la IP; terminan bien primero el segundo y después el tercero.
    const openSession = auth.openSession.bind(auth);
    const waiting: (() => void)[] = [];
    auth.openSession = async (credentials) => {
      unitOfWork.now += SECOND_MS;
      await new Promise<void>((resolve) => waiting.push(resolve));
      return openSession(credentials);
    };
    const start = async (changes: object = {}) => {
      const count = waiting.length;
      const reply = enter(changes);
      while (waiting.length === count) await new Promise((resolve) => setTimeout(resolve));
      return { reply, finish: waiting[count] };
    };
    const first = await start(WRONG);
    const second = await start();
    const third = await start();
    for (const { reply, finish } of [second, third, first]) {
      finish?.();
      await reply;
    }
    expect(counters().ip?.failures).toBe(2);
  });

  it('HU-CUE-003 · si el correo ya volvió a cero, deshacer no lo crea de nuevo', async () => {
    const { enter, counters, failed, setCounters, interrupt } = await startInterrupted(authFailure);
    setCounters({ email: failed(3, 60) });
    interrupt(() => enter({}, { ip: OTHER_IP }));
    expect((await enter()).status).toBe(500);
    expect(counters()).toEqual({ ip: undefined, email: undefined });
  });

  it('HU-CUE-003 · un intento que ya no está contado no resta nada', async () => {
    const { enter, unitOfWork, counters, failed, setCounters } = await startSignIn();
    const before = { ip: failed(3, 60) };
    setCounters(before);
    // La base guardó el ajuste, pero la confirmación no llegó.
    let isCompleted = false;
    unitOfWork.before = (operation) => {
      if (operation === 'complete') isCompleted = true;
    };
    const run = unitOfWork.run.bind(unitOfWork);
    unitOfWork.run = async (work) => {
      const result = await run(work);
      if (!isCompleted) return result;
      isCompleted = false;
      throw new Error('conexión perdida');
    };
    expect((await enter()).status).toBe(500);
    expect(counters()).toEqual({ ...before, email: undefined });
  });
});

describe('HU-CUE-003 · idempotencia', () => {
  it('HU-CUE-003 · un reintento recibe la misma sesión solo durante 5 minutos', async () => {
    const { enter, unitOfWork, accountId, authCalls, captcha } = await startSignIn();
    const first = await enter({}, { key: KEY });
    expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'done', resourceId: accountId });
    expect((await enter({}, { key: KEY })).text).toBe(first.text);
    expect(authCalls()).toBe(1);

    const { calls } = captcha;
    unitOfWork.now += 6 * MINUTE_MS;
    const later = await enter({}, { key: KEY });
    expect(later.status).toBe(201);
    expect(later.text).not.toBe(first.text);
    // Una sesión nueva pasa otra vez por el captcha y la contraseña.
    expect([captcha.calls, authCalls()]).toEqual([calls + 1, 2]);
  });

  it('HU-CUE-003 · repetir la llave de un fallo cuenta otro fallo', async () => {
    const { enter, counters } = await startSignIn();
    await enter(WRONG, { key: KEY });
    expect((await enter(WRONG, { key: KEY })).body).toMatchObject(invalidCredentials);
    expect(counters().email?.failures).toBe(2);
    expect((await enter({}, { key: KEY })).body).toMatchObject({ error: 'idempotency_key_reused' });
  });
});

describe('HU-CUE-003 · huellas', () => {
  it('HU-CUE-003 · el correo cuenta igual con otra escritura, y nunca se guarda en claro', async () => {
    const { enter, counters, unitOfWork } = await startSignIn();
    await enter({ ...WRONG, email: ' Ana.Perez@GMAIL.com ' }, { ip: OTHER_IP });
    expect(counters().email?.failures).toBe(1);
    expect(JSON.stringify(unitOfWork.state.signInFailures)).not.toMatch(
      new RegExp(`${EMAIL}|${OTHER_IP}|${IP}`),
    );
  });
});
