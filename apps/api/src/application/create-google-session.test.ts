// cspell:ignore jwks
import { googleSignInResponseSchema } from '@katinails/contracts';
import { describe, expect, it, vi } from 'vitest';
import { ServiceError } from '../errors.ts';
import { KEY, SECOND_MS } from '../testing/email-verification-setup.ts';
import {
  claimed,
  ID_TOKEN,
  IDENTITY,
  linked,
  NONCE,
  PREVIOUS_ID,
  restarted,
  startGoogle,
} from '../testing/google-setup.ts';
import { failing } from '../testing/registration-setup.ts';

const MINUTE_MS = 60 * SECOND_MS;
const internal = { error: 'internal_error' };

describe('HU-CUE-005 · entrar con Google', () => {
  it('HU-CUE-005 · una cuenta conocida entra, y la respuesta lleva solo lo necesario', async () => {
    const { enter, received, accountId, steps, unitOfWork } = startGoogle([linked]);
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

  it('HU-CUE-020 · un reinicio se audita con el id anterior y entrega la cuenta nueva', async () => {
    const { enter, unitOfWork, steps, accountId } = startGoogle([restarted]);
    const reply = await enter({ key: KEY });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({
      accountId,
      email: 'ana.perez@gmail.com',
      needsOnboarding: true,
      accountClaimed: true,
    });
    expect(steps.slice(-6)).toEqual([
      'linkGoogle',
      'record',
      'openGoogleSession',
      'finishGoogle',
      'saveResource',
      'complete',
    ]);
    expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'done', resourceId: accountId });
    expect(unitOfWork.state.audit).toStrictEqual([
      {
        action: 'account_claimed_by_google',
        entityType: 'account',
        entityId: PREVIOUS_ID,
        requestId: reply.headers.get('x-request-id'),
        device: expect.any(Object) as unknown,
        details: {},
      },
    ]);
  });

  it.each([
    ['con la cuenta nueva ya creada', claimed()],
    ['si Auth todavía no la creó', claimed(null)],
  ])('HU-CUE-020 · el aviso sigue %s, sin auditar otra vez', async (_case, link) => {
    const { enter, unitOfWork, accountId } = startGoogle([link]);
    const reply = await enter({ key: KEY });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({ accountId, accountClaimed: true, needsOnboarding: true });
    expect(unitOfWork.state.audit).toEqual([]);
    expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'done', resourceId: accountId });
  });
});

describe('HU-CUE-005 · rechazos', () => {
  it('HU-CUE-005 · un token que no vale: 401 sin tocar cuentas', async () => {
    const { enter, count, reports } = startGoogle([linked], () => Promise.resolve(undefined));
    const reply = await enter();
    expect(reply.status).toBe(401);
    expect(reply.body).toMatchObject({ error: 'invalid_credentials' });
    expect([count('linkGoogle'), count('openGoogleSession')]).toEqual([0, 0]);
    expect(reports).toEqual([]);
  });

  it('HU-CUE-005 · correo sin verificar por Google: 422 sin tocar cuentas', async () => {
    const identity = { ...IDENTITY, emailVerified: false };
    const { enter, count } = startGoogle([linked], () => Promise.resolve(identity));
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
      const { enter, count, unitOfWork } = startGoogle([{ state }]);
      const reply = await enter();
      expect(reply.status).toBe(status);
      expect(reply.body).toMatchObject({ error });
      expect([count('saveResource'), count('openGoogleSession')]).toEqual([0, 0]);
      expect(unitOfWork.state.googleSteps).toEqual([state]);
    },
  );

  it('HU-CUE-005 · un campo de más no llega a la base', async () => {
    const { enter, steps } = startGoogle([linked]);
    const reply = await enter({}, { turnstileToken: 'ficha' });
    expect(reply.body).toMatchObject({ error: 'validation_failed', fields: ['turnstileToken'] });
    expect(steps).toEqual([]);
  });

  it('HU-CUE-005 · hasta 120 solicitudes por minuto desde una IP, con su propio contador', async () => {
    const verify = vi.fn(() => Promise.resolve(undefined));
    const { enter, unitOfWork } = startGoogle([linked], verify);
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
    const { enter, count, reports } = startGoogle([linked], down);
    const reply = await enter();
    expect(reply.status).toBe(500);
    expect(reply.body).toMatchObject(internal);
    expect(reports[0]?.failures).toMatchObject([{ code: 'google:jwks_unavailable' }]);
    expect(count('linkGoogle')).toBe(0);
  });

  it('HU-CUE-005 · Auth caído: 500, y la misma llave entra después', async () => {
    const { enter, auth, reports } = startGoogle([linked]);
    auth.before = failing('openGoogleSession', new ServiceError('auth', 'sign_in:400'), 1);
    const reply = await enter({ key: KEY });
    expect(reply.status).toBe(500);
    expect(reply.body).toMatchObject(internal);
    expect(reports[0]?.failures).toMatchObject([{ code: 'auth:sign_in:400' }]);
    expect((await enter({ key: KEY })).status).toBe(201);
  });

  it.each([
    ['conocida', linked],
    ['reiniciada', claimed()],
  ])('HU-CUE-005 · cuenta %s: si Auth entra a otra, no entrega la sesión', async (_case, link) => {
    const { enter, auth, count } = startGoogle([link]);
    auth.googleAccountId = 'otra-cuenta';
    const reply = await enter();
    expect(reply.status).toBe(500);
    expect(reply.body).toMatchObject(internal);
    expect(reply.text).not.toContain('access-');
    expect(count('complete')).toBe(0);
  });

  it('HU-CUE-005 · sin permiso para entrar a una cuenta conocida: 500', async () => {
    const { enter, auth } = startGoogle([linked]);
    auth.googleAccountId = undefined;
    const reply = await enter();
    expect(reply.status).toBe(500);
    expect(reply.body).toMatchObject(internal);
  });

  it('HU-CUE-020 · si la auditoría falla, el reinicio se deshace', async () => {
    const { enter, unitOfWork, count } = startGoogle([restarted]);
    unitOfWork.before = failing('record', new Error('sin base'));
    expect((await enter({ key: KEY })).status).toBe(500);
    expect(unitOfWork.state.googleSteps).toEqual([]);
    expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'failed', resourceId: null });
    expect(count('openGoogleSession')).toBe(0);
  });

  it.each(['openGoogleSession', 'finishGoogle', 'complete'])(
    'HU-CUE-020 · si falla %s después del reinicio, el mismo envío entra y lo avisa',
    async (operation) => {
      const { enter, unitOfWork, auth, accountId } = startGoogle([restarted, claimed(null)]);
      const fail = failing(operation, new Error('falla'), 1);
      unitOfWork.before = fail;
      auth.before = fail;
      expect((await enter({ key: KEY })).status).toBe(500);
      expect(unitOfWork.state.keys[KEY]).toMatchObject({ status: 'failed', resourceId: null });
      const retry = await enter({ key: KEY });
      expect(retry.status).toBe(201);
      expect(retry.body).toMatchObject({ accountId, accountClaimed: true });
      expect(unitOfWork.state.audit).toHaveLength(1);
    },
  );

  it('HU-CUE-005 · quien perdió la llave no pide ninguna sesión', async () => {
    const { enter, unitOfWork, count } = startGoogle([linked]);
    unitOfWork.before = (operation) => {
      const row = unitOfWork.state.keys[KEY];
      if (operation === 'linkGoogle' && row) row.lease = 'de otra solicitud';
    };
    expect((await enter({ key: KEY })).status).toBe(500);
    expect(count('openGoogleSession')).toBe(0);
  });
});

describe('HU-CUE-005 · idempotencia y carreras', () => {
  it.each([
    ['nuevo', undefined],
    ['de una cuenta reiniciada', restarted],
  ])(
    'HU-CUE-005 · si otro registro toma en medio un correo %s, pide repetir y la misma llave entra',
    async (_case, first) => {
      const { enter, auth, accountId, count } = startGoogle([first, claimed()]);
      auth.googleAccountId = undefined;
      const reply = await enter({ key: KEY });
      expect(reply.status).toBe(409);
      expect(reply.body).toMatchObject({ error: 'request_in_progress' });
      expect(count('finishGoogle')).toBe(0);
      auth.googleAccountId = accountId;
      const retry = await enter({ key: KEY });
      expect(retry.status).toBe(201);
      expect(retry.body).toMatchObject({ accountId, accountClaimed: true });
    },
  );

  it.each([
    ['conocida', [linked]],
    ['nueva', [undefined]],
    ['reiniciada', [restarted]],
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
    const { enter, auth, unitOfWork, lines, reports } = startGoogle([restarted]);
    await enter();
    auth.before = failing('openGoogleSession', new Error(`falló con ${ID_TOKEN}`));
    const failed = await enter();
    const written = JSON.stringify([lines, reports, unitOfWork.state, failed.text]);
    for (const secret of [ID_TOKEN, NONCE, 'gmail.com', IDENTITY.sub, 'access-']) {
      expect(written.toLowerCase()).not.toContain(secret);
    }
  });
});
