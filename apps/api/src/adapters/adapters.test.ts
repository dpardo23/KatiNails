import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestLog } from '../ports/services.ts';
import { createLocalMailer } from './mail/local-mailer.ts';
import { createResendMailer } from './mail/resend-mailer.ts';
import { createErrorReporter } from './sentry/error-reporter.ts';
import { createAuthGateway } from './supabase-auth/auth-gateway.ts';
import { createCaptchaVerifier } from './turnstile/captcha-verifier.ts';

/** `fetch` de mentira que recuerda lo que se envió. */
function fakeFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
}
const downFetch = () => vi.fn<typeof fetch>(() => Promise.reject(new Error('secreto en la red')));
const sentBody = (request: ReturnType<typeof fakeFetch>) =>
  request.mock.calls[0]?.[1]?.body as string;

describe('HU-CUE-001 · Turnstile', () => {
  const verify = (request: typeof fetch) =>
    createCaptchaVerifier({ secretKey: 'llave', fetch: request }).verify('ficha', 'llave-1');

  it('HU-CUE-001 · acepta y rechaza según Cloudflare', async () => {
    const accepted = fakeFetch(200, { success: true });
    expect(await verify(accepted)).toBe(true);
    expect(JSON.parse(sentBody(accepted))).toEqual({
      secret: 'llave',
      response: 'ficha',
      idempotency_key: 'llave-1',
    });
    const codes = ['invalid-input-response'];
    expect(await verify(fakeFetch(200, { success: false, 'error-codes': codes }))).toBe(false);
  });

  it.each([
    ['sin red', downFetch(), 'turnstile:unreachable'],
    ['respuesta rara', fakeFetch(500, { message: 'x' }), 'turnstile:invalid_response'],
    ['respuesta vacía', fakeFetch(200, null), 'turnstile:invalid_response'],
    [
      'llave mala',
      fakeFetch(200, { success: false, 'error-codes': ['invalid-input-secret'] }),
      'turnstile:invalid-input-secret',
    ],
  ])('HU-CUE-001 · falla cerrada: %s', async (_case, request, code) => {
    await expect(verify(request)).rejects.toMatchObject({ name: 'ServiceError', code });
  });
});

describe('HU-CUE-001 · Supabase Auth', () => {
  const gateway = (request: typeof fetch, secretKey = 'jwt') =>
    createAuthGateway({ supabaseUrl: 'http://auth.test', secretKey, fetch: request });
  const user = { id: 'id-1', email: 'ana@correo.com', password: 'luna verde', keyMark: 'marca' };
  const session = {
    access_token: 'a',
    refresh_token: 'r',
    expires_in: 3600,
    expires_at: 1,
    token_type: 'bearer',
  };

  it('HU-CUE-001 · crea la usuaria confirmada, con origen "api" y la marca de su llave', async () => {
    const request = fakeFetch(200, { id: 'id-1' });
    await gateway(request).createUser(user);
    expect(request.mock.calls[0]?.[0]).toBe('http://auth.test/auth/v1/admin/users');
    const { keyMark, ...sent } = user;
    expect(JSON.parse(sentBody(request))).toEqual({
      ...sent,
      email_confirm: true,
      app_metadata: { origin: 'api', idempotency_mark: keyMark },
    });
  });

  it('HU-CUE-001 · una llave nueva va solo en apikey', async () => {
    const [previous, current] = [fakeFetch(200, session), fakeFetch(200, session)];
    await gateway(previous).signIn(user);
    await gateway(current, 'sb_secret_x').signIn(user);
    expect(previous.mock.calls[0]?.[1]?.headers).toMatchObject({ Authorization: 'Bearer jwt' });
    expect(current.mock.calls[0]?.[1]?.headers).not.toHaveProperty('Authorization');
  });

  it('HU-CUE-001 · correo repetido en Auth', async () => {
    const request = fakeFetch(422, { error_code: 'email_exists', msg: 'ana@correo.com' });
    await expect(gateway(request).createUser(user)).rejects.toMatchObject({ code: 'email_taken' });
  });

  it('HU-CUE-001 · carrera en Auth: el segundo intento dice que el correo existe', async () => {
    const request = fakeFetch(422, { error_code: 'email_exists' });
    const failure = { error_code: 'unexpected_failure' };
    request.mockResolvedValueOnce(new Response(JSON.stringify(failure), { status: 500 }));
    await expect(gateway(request).createUser(user)).rejects.toMatchObject({ code: 'email_taken' });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('HU-CUE-001 · los demás errores no llevan lo que dijo Auth', async () => {
    const request = fakeFetch(500, { msg: 'secreto' });
    const failures = await Promise.allSettled([
      gateway(request).createUser(user),
      gateway(request).deleteUser('id-1'),
      gateway(request).signIn(user),
      gateway(fakeFetch(200, { user: 'secreto' })).signIn(user),
      gateway(downFetch()).signIn(user),
    ]);
    const reasons = failures.map((result) => String((result as PromiseRejectedResult).reason));
    expect(reasons).toEqual([
      'ServiceError: auth:create_user:500',
      'ServiceError: auth:delete_user:500',
      'ServiceError: auth:sign_in:500',
      'ServiceError: auth:invalid_session:200',
      'ServiceError: auth:unreachable',
    ]);
  });

  it('HU-CUE-001 · la sesión llega sin los datos de la usuaria', async () => {
    const request = fakeFetch(200, { ...session, user: { email: user.email }, weak: null });
    expect(await gateway(request).signIn(user)).toStrictEqual(session);
  });

  it('HU-CUE-001 · borrar a quien no existe no es un error', async () => {
    await expect(gateway(fakeFetch(404, {})).deleteUser('id-1')).resolves.toBeUndefined();
  });
});

describe('HU-CUE-003 · Supabase Auth', () => {
  const credentials = { email: 'ana@correo.com', password: 'luna verde' };
  const open = (request: typeof fetch) =>
    createAuthGateway({
      supabaseUrl: 'http://auth.test',
      secretKey: 'jwt',
      fetch: request,
    }).openSession(credentials);
  const session = {
    access_token: 'a',
    refresh_token: 'r',
    expires_in: 3600,
    expires_at: 1,
    token_type: 'bearer',
  };
  const wrong = { error_code: 'invalid_credentials', msg: 'secreto' };

  it('HU-CUE-003 · devuelve la cuenta aparte de la sesión', async () => {
    const request = fakeFetch(200, { ...session, user: { id: 'id-1', email: 'ana@correo.com' } });
    expect(await open(request)).toStrictEqual({ accountId: 'id-1', session });
    expect(JSON.parse(sentBody(request))).toEqual(credentials);
  });

  it('HU-CUE-003 · solo el 400 "invalid_credentials" es una contraseña incorrecta', async () => {
    await expect(open(fakeFetch(400, wrong))).rejects.toMatchObject({
      name: 'ApiError',
      code: 'invalid_credentials',
    });
  });

  it.each([
    ['429', fakeFetch(429, { error_code: 'over_request_rate_limit' }), 'auth:sign_in:429'],
    ['429 con ese código', fakeFetch(429, wrong), 'auth:sign_in:429'],
    ['5xx', fakeFetch(500, wrong), 'auth:sign_in:500'],
    ['otro 400', fakeFetch(400, { error_code: 'validation_failed' }), 'auth:sign_in:400'],
    ['400 sin cuerpo', fakeFetch(400, null), 'auth:sign_in:400'],
    ['sesión sin la usuaria', fakeFetch(200, session), 'auth:invalid_session:200'],
    ['usuaria sin id', fakeFetch(200, { ...session, user: null }), 'auth:invalid_session:200'],
    ['respuesta vacía', fakeFetch(200, null), 'auth:invalid_session:200'],
    ['sin red', downFetch(), 'auth:unreachable'],
  ])('HU-CUE-003 · es una falla del servicio: %s', async (_case, request, code) => {
    await expect(open(request)).rejects.toMatchObject({ name: 'ServiceError', code });
  });

  it('HU-CUE-003 · en el registro, ese mismo 400 sigue siendo una falla', async () => {
    const gateway = createAuthGateway({
      supabaseUrl: 'http://auth.test',
      secretKey: 'jwt',
      fetch: fakeFetch(400, wrong),
    });
    await expect(gateway.signIn(credentials)).rejects.toMatchObject({
      name: 'ServiceError',
      code: 'auth:sign_in:400',
    });
  });
});

describe('HU-CUE-006 · Supabase Auth', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const start = (request: typeof fetch) =>
    createAuthGateway({
      supabaseUrl: 'http://auth.test',
      secretKey: 'jwt',
      fetch: request,
    }).changePassword('id-1', 'sol de mayo');
  /** Adelanta el reloj: la espera entre los dos cambios no se vive de verdad. */
  const change = (request: typeof fetch) => Promise.all([start(request), vi.runAllTimersAsync()]);

  it('HU-CUE-006 · cambia solo la contraseña de esa cuenta', async () => {
    const request = fakeFetch(200, { id: 'id-1' });
    await change(request);
    const [url, init] = request.mock.calls[0] ?? [];
    expect([url, init?.method]).toEqual(['http://auth.test/auth/v1/admin/users/id-1', 'PUT']);
    expect(JSON.parse(sentBody(request))).toEqual({ password: 'sol de mayo' });
  });

  it('HU-CUE-006 · guarda dos veces la contraseña para cerrar todas las sesiones', async () => {
    const request = fakeFetch(200, { id: 'id-1' });
    await change(request);
    const sent = request.mock.calls.map(([url, init]) => [url, init?.method, init?.body]);
    const put = [
      'http://auth.test/auth/v1/admin/users/id-1',
      'PUT',
      JSON.stringify({ password: 'sol de mayo' }),
    ];
    expect(sent).toEqual([put, put]);
  });

  it('HU-CUE-006 · espera 1 s antes de repetir el cambio', async () => {
    const request = fakeFetch(200, { id: 'id-1' });
    const changing = start(request);
    await vi.advanceTimersByTimeAsync(999);
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(request).toHaveBeenCalledTimes(2);
    await changing;
  });

  it('HU-CUE-006 · falla si la repetición falla', async () => {
    const request = fakeFetch(500, { msg: 'sol de mayo' });
    request.mockResolvedValueOnce(new Response('{}', { status: 200 }));
    await expect(change(request)).rejects.toMatchObject({
      name: 'ServiceError',
      message: 'auth:change_password:500',
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['con un rechazo', fakeFetch(422, { msg: 'sol de mayo' }), 'auth:change_password:422'],
    ['sin la cuenta', fakeFetch(404, {}), 'auth:change_password:404'],
    ['sin red', downFetch(), 'auth:unreachable'],
  ])('HU-CUE-006 · %s falla sin contar lo que dijo Auth', async (_case, request, code) => {
    await expect(change(request)).rejects.toMatchObject({ name: 'ServiceError', message: code });
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('HU-CUE-001 · Sentry', () => {
  const log: RequestLog = {
    request_id: 'req-1',
    command: 'create_registration',
    status: 500,
    code: 'internal_error',
    duration_ms: 10,
    external_ms: 5,
    failures: [{ stage: 'request', name: 'PostgresError', code: '23514' }],
  };
  const options = { dsn: 'https://publica@sentry.test/42', environment: 'local' };

  it('HU-CUE-001 · envía lo mismo que el registro', async () => {
    const request = fakeFetch(200, {});
    await createErrorReporter({ ...options, fetch: request }).report(log);
    expect(request.mock.calls[0]?.[0]).toBe('https://sentry.test/api/42/envelope/');
    const event = JSON.parse(sentBody(request).split('\n')[2] ?? '') as Record<string, unknown>;
    expect(event).toMatchObject({
      message: 'create_registration: request PostgresError 23514',
      environment: 'local',
      extra: log,
    });
  });

  it('HU-CUE-001 · sin DSN o sin red no falla', async () => {
    await createErrorReporter({ ...options, dsn: undefined }).report(log);
    await createErrorReporter({ ...options, fetch: downFetch() }).report(log);
  });
});

describe('HU-CUE-002 · correo', () => {
  const mail = { to: 'ana@correo.com', subject: 'Asunto', text: 'Cuerpo', idempotencyKey: 'e-1' };
  const from = 'Katinails <hola@example.com>';
  const resend = (request: typeof fetch) =>
    createResendMailer({ apiKey: 'llave', from, fetch: request }).send(mail);

  it('HU-CUE-002 · Resend recibe el correo con su llave de idempotencia', async () => {
    const request = fakeFetch(200, { id: 'x' });
    await resend(request);
    const [url, init] = request.mock.calls[0] ?? [];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer llave',
      'Idempotency-Key': 'e-1',
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(sentBody(request))).toEqual({
      from,
      to: ['ana@correo.com'],
      subject: 'Asunto',
      text: 'Cuerpo',
    });
  });

  it('HU-CUE-002 · en local va al buzón de prueba', async () => {
    const request = fakeFetch(200, { ID: 'x' });
    await createLocalMailer({ fetch: request }).send(mail);
    expect(request.mock.calls[0]?.[0]).toBe('http://inbucket:8025/api/v1/send');
    expect(JSON.parse(sentBody(request))).toMatchObject({
      To: [{ Email: 'ana@correo.com' }],
      Subject: 'Asunto',
      Text: 'Cuerpo',
    });
  });

  it.each([
    ['sin red', downFetch(), 'mail:unreachable'],
    ['con un rechazo', fakeFetch(422, { message: 'ana@correo.com' }), 'mail:422'],
  ])('HU-CUE-002 · %s falla sin contar lo que dijo el servicio', async (_case, request, code) => {
    await expect(resend(request)).rejects.toMatchObject({ code, message: code });
  });
});
