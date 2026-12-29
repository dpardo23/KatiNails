// cspell:ignore jwks
import { googleSignInResponseSchema } from '@katinails/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceError } from '../errors.ts';
import { KEY, SECOND_MS } from '../testing/email-verification-setup.ts';
import { ID_TOKEN, IDENTITY, linked, NONCE, startGoogle } from '../testing/google-setup.ts';
import { failing } from '../testing/registration-setup.ts';

const MINUTE_MS = 60 * SECOND_MS;
const internal = { error: 'internal_error' };
const CLOSE = 'closeSessions:cuenta-de-ana';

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
    const { session } = googleSignInResponseSchema.pick({ session: true }).parse(reply.body);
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
    expect(steps.slice(-5)).toEqual([
      'insert',
      'linkGoogle',
      'saveResource',
      'openGoogleSession',
      'complete',
    ]);
    expect(unitOfWork.state.audit).toEqual([]);
  });

  it('HU-CUE-005 · un correo nuevo se vincula después de que Auth crea la cuenta', async () => {
    const { enter, steps, unitOfWork, accountId } = startGoogle([
      undefined,
      linked({ hasProfile: false }),
    ]);
    const reply = await enter({ key: KEY });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({ needsOnboarding: true, accountClaimed: false });
    expect(steps.slice(-5)).toEqual([
      'linkGoogle',
      'openGoogleSession',
      'linkGoogle',
      'saveResource',
      'complete',
    ]);
    expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'done', resourceId: accountId });
  });

  it('HU-CUE-005 · una toma se audita y cierra las sesiones otra vez antes de pedir la nueva', async () => {
    const setup = startGoogle([linked({ state: 'claimed' })]);
    const { enter, auth, unitOfWork, steps, accountId } = setup;
    const times: Record<string, number> = {};
    const mark = (operation: string) => {
      steps.push(operation);
      times[operation] = Date.now();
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
      'actAsClient',
      CLOSE,
      'openGoogleSession',
      'complete',
    ]);
    expect((times[CLOSE] ?? 0) - (times['record'] ?? 0)).toBeGreaterThanOrEqual(SECOND_MS);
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
  });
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

  it('HU-CUE-005 · una cuenta bloqueada: 403 sin pedir la sesión', async () => {
    const { enter, count } = startGoogle([{ state: 'blocked' }]);
    const reply = await enter();
    expect(reply.status).toBe(403);
    expect(reply.body).toMatchObject({ error: 'forbidden' });
    expect([count('saveResource'), count('openGoogleSession')]).toEqual([0, 0]);
  });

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

  it.each([
    ['una cuenta conocida', [linked()]],
    ['un correo nuevo', [undefined, linked()]],
  ])('HU-CUE-005 · %s: si Auth entra a otra, no entrega la sesión', async (_case, links) => {
    const { enter, auth, count } = startGoogle(links);
    auth.googleAccountId = 'otra-cuenta';
    const reply = await enter();
    expect(reply.status).toBe(500);
    expect(reply.body).toMatchObject(internal);
    expect(reply.text).not.toContain('access-');
    expect(count('complete')).toBe(0);
  });

  it('HU-CUE-005 · si la cuenta nueva no aparece en la base, no entrega la sesión', async () => {
    const { enter } = startGoogle([undefined]);
    const reply = await enter();
    expect(reply.status).toBe(500);
    expect(reply.text).not.toContain('access-');
  });

  it('HU-CUE-005 · si la auditoría falla, la toma no sigue', async () => {
    const { enter, unitOfWork, count } = startGoogle([linked({ state: 'claimed' })]);
    unitOfWork.before = failing('record', new Error('sin base'));
    expect((await enter({ key: KEY })).status).toBe(500);
    expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'failed', resourceId: null });
    expect(count('openGoogleSession')).toBe(0);
  });

  it('HU-CUE-005 · si el segundo cierre falla, no pide la sesión', async () => {
    const { enter, unitOfWork, count } = startGoogle([linked({ state: 'claimed' })]);
    unitOfWork.before = failing(CLOSE, new Error('sin base'));
    expect((await enter()).status).toBe(500);
    expect(count('openGoogleSession')).toBe(0);
  });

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
  it('HU-CUE-005 · alguien registró el correo en medio: pide repetir, y la misma llave entra', async () => {
    const { enter, unitOfWork, count } = startGoogle([
      undefined,
      linked({ state: 'claimed' }),
      linked(),
    ]);
    const reply = await enter({ key: KEY });
    expect(reply.status).toBe(409);
    expect(reply.body).toMatchObject({ error: 'request_in_progress' });
    // La toma se conserva, auditada y con sus sesiones cerradas otra vez.
    expect(unitOfWork.state.audit).toMatchObject([{ action: 'account_claimed_by_google' }]);
    expect(count(CLOSE)).toBe(1);
    expect((await enter({ key: KEY })).status).toBe(201);
  });

  it.each([
    ['conocida', [linked()]],
    ['nueva', [undefined, linked()]],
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
    const { enter, auth, unitOfWork, lines, reports } = startGoogle([linked({ state: 'claimed' })]);
    await enter();
    auth.before = failing('openGoogleSession', new Error(`falló con ${ID_TOKEN}`));
    const failed = await enter();
    const written = JSON.stringify([lines, reports, unitOfWork.state, failed.text]);
    for (const secret of [ID_TOKEN, NONCE, 'gmail.com', IDENTITY.sub, 'access-']) {
      expect(written.toLowerCase()).not.toContain(secret);
    }
  });
});
