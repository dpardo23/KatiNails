// cspell:ignore jwks
import { googleSignInResponseSchema } from '@katinails/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceError } from '../errors.ts';
import { KEY, SECOND_MS } from '../testing/email-verification-setup.ts';
import { ID_TOKEN, IDENTITY, linked, NONCE, startGoogle } from '../testing/google-setup.ts';
import { failing } from '../testing/registration-setup.ts';

const MINUTE_MS = 60 * SECOND_MS;
const internal = { error: 'internal_error' };
const claimed = linked({ state: 'claimed' });

// El reloj avanza solo hasta la próxima espera: ninguna se vive de verdad.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setTimerTickMode('nextTimerAsync');
});
afterEach(() => vi.useRealTimers());

describe('HU-CUE-005 · entrar con Google', () => {
  it('HU-CUE-005 · una cuenta conocida entra, y la respuesta lleva solo lo necesario', async () => {
    const { enter, received, accountId, steps, unitOfWork } = startGoogle([linked()]);
    const reply = await enter({ key: KEY });
    expect(reply.status).toBe(201);
    const { session } = reply.body as { session: unknown };
    expect(googleSignInResponseSchema.shape.session.safeParse(session).success).toBe(true);
    expect(reply.body).toStrictEqual({
      session,
      accountId,
      email: 'ana.perez@gmail.com',
      emailVerified: true,
      needsOnboarding: false,
      accountClaimed: false,
    });
    expect(reply.headers.get('cache-control')).toBe('no-store');
    const email = 'ana.perez+citas@gmail.com';
    const emailNormalized = 'anaperez@gmail.com';
    expect(received).toEqual([{ sub: IDENTITY.sub, email, emailNormalized }]);
    expect(steps.slice(-6)).toEqual([
      'insert',
      'linkGoogle',
      'saveResource',
      'openGoogleSession',
      'finishGoogle',
      'complete',
    ]);
    expect(unitOfWork.state.audit).toEqual([]);
  });

  it('HU-CUE-005 · un correo nuevo: Auth crea la cuenta y la respuesta sale del token', async () => {
    const { enter, steps, unitOfWork, accountId } = startGoogle([undefined]);
    const reply = await enter({ key: KEY });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({
      accountId,
      email: 'ana.perez+citas@gmail.com',
      needsOnboarding: true,
      accountClaimed: false,
    });
    expect(steps.slice(-5)).toEqual([
      'linkGoogle',
      'openGoogleSession',
      'finishGoogle',
      'saveResource',
      'complete',
    ]);
    expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'done', resourceId: accountId });
  });

  // La segunda puede encontrarla ya terminada por otro inicio a la vez.
  it.each(['claimed', 'linked'] as const)(
    'HU-CUE-005 · una toma se audita una vez y se repite antes de pedir la sesión (%s)',
    async (state) => {
      const { enter, auth, unitOfWork, steps, accountId } = startGoogle([
        claimed,
        linked({ state }),
      ]);
      const links: number[] = [];
      const mark = (operation: string) => {
        steps.push(operation);
        if (operation === 'linkGoogle') links.push(Date.now());
      };
      unitOfWork.before = mark;
      auth.before = mark;
      const reply = await enter();
      expect(reply.status).toBe(201);
      expect(reply.body).toMatchObject({ accountClaimed: true, needsOnboarding: false });
      expect(steps.slice(-8)).toEqual([
        'linkGoogle',
        'saveResource',
        'actAsClient',
        'record',
        'linkGoogle',
        'openGoogleSession',
        'finishGoogle',
        'complete',
      ]);
      const [first = 0, second = 0] = links;
      expect(second - first).toBeGreaterThanOrEqual(SECOND_MS);
      expect(unitOfWork.state.audit).toStrictEqual([
        {
          action: 'account_claimed_by_google',
          entityType: 'account',
          entityId: accountId,
          requestId: reply.headers.get('x-request-id'),
          device: expect.any(Object) as unknown,
          details: {},
        },
      ]);
    },
  );
});

describe('HU-CUE-005 · rechazos', () => {
  it('HU-CUE-005 · un token que no vale: 401 sin tocar cuentas', async () => {
    const { enter, count, reports } = startGoogle([linked()], () => Promise.resolve(undefined));
    const reply = await enter();
    expect(reply.status).toBe(401);
    expect(reply.body).toMatchObject({ error: 'invalid_credentials' });
    expect([count('linkGoogle'), count('openGoogleSession')]).toEqual([0, 0]);
    expect(reports).toEqual([]);
  });

  it('HU-CUE-005 · correo sin verificar por Google: 422 sin tocar cuentas', async () => {
    const identity = { ...IDENTITY, emailVerified: false };
    const { enter, count } = startGoogle([linked()], () => Promise.resolve(identity));
    const reply = await enter();
    expect(reply.status).toBe(422);
    expect(reply.body).toMatchObject({ error: 'google_email_unverified' });
    expect([count('linkGoogle'), count('openGoogleSession')]).toEqual([0, 0]);
  });

  it.each([
    ['blocked', 403, 'forbidden'],
    ['in_progress', 409, 'request_in_progress'],
  ] as const)(
    'HU-CUE-005 · %s: no pide la sesión, y lo que hizo la base se guarda',
    async (state, status, error) => {
      const first = startGoogle([{ state }]);
      const reply = await first.enter();
      expect(reply.status).toBe(status);
      expect(reply.body).toMatchObject({ error });
      expect([first.count('saveResource'), first.count('openGoogleSession')]).toEqual([0, 0]);
      expect(first.unitOfWork.state.googleSteps).toEqual([state]);

      // Lo mismo si aparece al repetir la toma.
      const second = startGoogle([claimed, { state }]);
      expect((await second.enter()).body).toMatchObject({ error });
      expect(second.count('openGoogleSession')).toBe(0);
      expect(second.unitOfWork.state.googleSteps).toEqual(['claimed', state]);
    },
  );

  it('HU-CUE-005 · un campo de más no llega a la base', async () => {
    const { enter, steps } = startGoogle([linked()]);
    const reply = await enter({}, { turnstileToken: 'ficha' });
    expect(reply.body).toMatchObject({ error: 'validation_failed', fields: ['turnstileToken'] });
    expect(steps).toEqual([]);
  });

  it('HU-CUE-005 · hasta 120 solicitudes por minuto desde una IP, con su propio contador', async () => {
    const verify = vi.fn(() => Promise.resolve(undefined));
    const { enter, unitOfWork } = startGoogle([linked()], verify);
    for (let sent = 1; sent <= 120; sent += 1) expect((await enter()).status).toBe(401);
    const rejected = await enter();
    expect(rejected.status).toBe(429);
    expect(rejected.body).toMatchObject({ error: 'rate_limited', retryAfter: 60 });
    expect(verify).toHaveBeenCalledTimes(120);
    expect(Object.keys(unitOfWork.state.hits)).toHaveLength(1);
    expect((await enter({ ip: '10.2.2.2' })).status).toBe(401);
  });
});

describe('HU-CUE-005 · fallas', () => {
  it('HU-CUE-005 · llaves de Google caídas: 500 sin tocar cuentas', async () => {
    const down = () => Promise.reject(new ServiceError('google', 'jwks_unavailable'));
    const { enter, count, reports } = startGoogle([linked()], down);
    const reply = await enter();
    expect(reply.status).toBe(500);
    expect(reply.body).toMatchObject(internal);
    expect(reports[0]?.failures).toMatchObject([{ code: 'google:jwks_unavailable' }]);
    expect(count('linkGoogle')).toBe(0);
  });

  it('HU-CUE-005 · Auth caído: 500, y la misma llave entra después', async () => {
    const { enter, auth, reports } = startGoogle([linked()]);
    auth.before = failing('openGoogleSession', new ServiceError('auth', 'sign_in:400'), 1);
    const reply = await enter({ key: KEY });
    expect(reply.status).toBe(500);
    expect(reply.body).toMatchObject(internal);
    expect(reports[0]?.failures).toMatchObject([{ code: 'auth:sign_in:400' }]);
    expect((await enter({ key: KEY })).status).toBe(201);
  });

  it('HU-CUE-005 · si Auth entra a otra cuenta, no entrega la sesión', async () => {
    const { enter, auth, count } = startGoogle([linked()]);
    auth.googleAccountId = 'otra-cuenta';
    const reply = await enter();
    expect(reply.status).toBe(500);
    expect(reply.body).toMatchObject(internal);
    expect(reply.text).not.toContain('access-');
    expect(count('complete')).toBe(0);
  });

  it('HU-CUE-005 · sin permiso para entrar a una cuenta conocida: 500', async () => {
    const { enter, auth } = startGoogle([linked()]);
    auth.googleAccountId = undefined;
    const reply = await enter();
    expect(reply.status).toBe(500);
    expect(reply.body).toMatchObject(internal);
  });

  it.each([
    ['desaparece', undefined],
    ['es otra', linked({ id: 'otra-cuenta' })],
  ])('HU-CUE-005 · si al repetir la toma la cuenta %s, pide repetir', async (_case, again) => {
    const { enter, count } = startGoogle([claimed, again]);
    expect((await enter()).body).toMatchObject({ error: 'request_in_progress' });
    expect(count('openGoogleSession')).toBe(0);
  });

  it('HU-CUE-005 · si la auditoría falla, la toma no sigue', async () => {
    const { enter, unitOfWork, count } = startGoogle([claimed]);
    unitOfWork.before = failing('record', new Error('sin base'));
    expect((await enter({ key: KEY })).status).toBe(500);
    expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'failed', resourceId: null });
    expect(count('openGoogleSession')).toBe(0);
  });

  it('HU-CUE-005 · si falla la segunda toma, no pide la sesión', async () => {
    const { enter, unitOfWork, count } = startGoogle([claimed]);
    unitOfWork.before = (operation) => {
      const isSecond = operation === 'linkGoogle' && unitOfWork.state.googleSteps.length === 1;
      if (isSecond) throw new Error('sin base');
    };
    expect((await enter()).status).toBe(500);
    expect(count('openGoogleSession')).toBe(0);
  });

  it.each(['openGoogleSession', 'finishGoogle', 'complete'])(
    'HU-CUE-005 · si falla %s, la toma sigue pendiente y el reintento la avisa',
    async (operation) => {
      const { enter, unitOfWork, auth } = startGoogle([claimed]);
      const fail = failing(operation, new Error('falla'), 1);
      unitOfWork.before = fail;
      auth.before = fail;
      expect((await enter({ key: KEY })).status).toBe(500);
      expect(unitOfWork.state.googleSteps).toEqual(['claimed', 'claimed']);
      const retry = await enter({ key: KEY });
      expect(retry.status).toBe(201);
      expect(retry.body).toMatchObject({ accountClaimed: true });
      expect(unitOfWork.state.googleSteps.at(-1)).toBe('finished');
    },
  );

  it('HU-CUE-005 · quien perdió la llave no pide ninguna sesión', async () => {
    const { enter, unitOfWork, count } = startGoogle([linked()]);
    unitOfWork.before = (operation) => {
      const row = unitOfWork.state.keys[KEY];
      if (operation === 'linkGoogle' && row) row.lease = 'de otra solicitud';
    };
    expect((await enter({ key: KEY })).status).toBe(500);
    expect(count('openGoogleSession')).toBe(0);
  });
});

describe('HU-CUE-005 · idempotencia y carreras', () => {
  it('HU-CUE-005 · si el correo ganó una cuenta en medio, pide repetir y la misma llave entra', async () => {
    const { enter, auth, accountId, count } = startGoogle([undefined, claimed]);
    auth.googleAccountId = undefined;
    const reply = await enter({ key: KEY });
    expect(reply.status).toBe(409);
    expect(reply.body).toMatchObject({ error: 'request_in_progress' });
    expect(count('finishGoogle')).toBe(0);
    auth.googleAccountId = accountId;
    const retry = await enter({ key: KEY });
    expect(retry.status).toBe(201);
    expect(retry.body).toMatchObject({ accountId, accountClaimed: true });
  });

  it.each([
    ['conocida', [linked()]],
    ['nueva', [undefined]],
  ])(
    'HU-CUE-005 · cuenta %s: un reintento recibe la misma sesión solo durante 5 minutos',
    async (_case, links) => {
      const { enter, unitOfWork, count } = startGoogle(links);
      const first = await enter({ key: KEY });
      expect((await enter({ key: KEY })).text).toBe(first.text);
      expect(count('openGoogleSession')).toBe(1);
      unitOfWork.now += 6 * MINUTE_MS;
      const later = await enter({ key: KEY });
      expect(later.status).toBe(201);
      expect(later.text).not.toBe(first.text);
    },
  );

  it('HU-CUE-005 · ni el token, ni el nonce, ni el correo quedan guardados o en el registro', async () => {
    const { enter, auth, unitOfWork, lines, reports } = startGoogle([claimed]);
    await enter();
    auth.before = failing('openGoogleSession', new Error(`falló con ${ID_TOKEN}`));
    const failed = await enter();
    const written = JSON.stringify([lines, reports, unitOfWork.state, failed.text]);
    for (const secret of [ID_TOKEN, NONCE, 'gmail.com', IDENTITY.sub, 'access-']) {
      expect(written.toLowerCase()).not.toContain(secret);
    }
  });
});
