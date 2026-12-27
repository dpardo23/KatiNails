import { describe, expect, it } from 'vitest';
import { APP_ORIGIN, clientSession, failing, form, setUp } from './testing/registration-setup.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('api', () => {
  it('T-00 · /api/health responde ok', async () => {
    const res = await setUp().app.request('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });
});

describe('T-01 · request_id en la app', () => {
  it('T-01 · /api/health trae X-Request-Id', async () => {
    const res = await setUp().app.request('/api/health');
    expect(res.headers.get('X-Request-Id')).toMatch(UUID);
  });

  it('T-01 · una ruta que no existe también trae X-Request-Id', async () => {
    const res = await setUp().app.request('/api/no-existe', { headers: clientSession });
    expect(res.status).toBe(404);
    expect(res.headers.get('X-Request-Id')).toMatch(UUID);
  });
});

describe('HU-CUE-001 · errores, orígenes y registro de la app', () => {
  it('HU-CUE-001 · una ruta que no existe responde con la forma de siempre', async () => {
    const res = await setUp().app.request('/api/no-existe', { headers: clientSession });
    const request_id = res.headers.get('X-Request-Id');
    expect(await res.json()).toStrictEqual({ error: 'not_found', request_id });
  });

  it('HU-CUE-001 · otro origen se rechaza y nunca se nombra', async () => {
    const { submit, unitOfWork } = setUp();
    const reply = await submit(form, { headers: { Origin: 'https://otro-sitio.com' } });
    expect(reply.status).toBe(403);
    expect(reply.body).toMatchObject({ error: 'origin_not_allowed' });
    expect(reply.headers.get('access-control-allow-origin')).toBeNull();
    expect(unitOfWork.state.keys).toEqual({});
  });

  it('HU-CUE-001 · la app puede leer la respuesta y su X-Request-Id', async () => {
    const { headers } = await setUp().submit();
    expect(headers.get('access-control-allow-origin')).toBe(APP_ORIGIN);
    expect(headers.get('access-control-expose-headers')).toBe('x-request-id');
  });

  it.each([
    [APP_ORIGIN, 204, APP_ORIGIN],
    ['https://otro-sitio.com', 403, null],
  ])('HU-CUE-001 · consulta previa de CORS desde %s', async (origin, status, allowed) => {
    const { app } = setUp();
    const headers = { Origin: origin, 'Access-Control-Request-Method': 'POST' };
    const res = await app.request('/api/registrations', { method: 'OPTIONS', headers });
    expect(res.status).toBe(status);
    expect(res.headers.get('access-control-allow-origin')).toBe(allowed);
    if (allowed === null) return;
    expect(res.headers.get('access-control-allow-headers')).toBe(
      'authorization,content-type,idempotency-key,x-region',
    );
    expect(res.headers.get('access-control-allow-methods')).toBe('GET,POST,PUT');
  });

  it('HU-CUE-001 · una línea JSON por solicitud, con solo los campos previstos', async () => {
    const { submit, lines, reports } = setUp();
    const { headers } = await submit();
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '')).toStrictEqual({
      request_id: headers.get('x-request-id'),
      command: 'create_registration',
      status: 201,
      code: 'ok',
      duration_ms: expect.any(Number) as unknown,
      external_ms: expect.any(Number) as unknown,
    });
    expect(reports).toEqual([]);
  });

  it('HU-CUE-001 · una falla de Postgres deja código, tabla y restricción, sin su mensaje', async () => {
    const { submit, unitOfWork, lines, reports } = setUp();
    const error = Object.assign(new Error(`Key (email)=(${form.email}) already exists`), {
      name: 'PostgresError',
      code: '23514',
      table_name: 'profiles',
      constraint_name: 'profiles_last_names_check',
      detail: `Failing row contains (${form.lastNames})`,
    });
    unitOfWork.before = failing('create', error);
    const reply = await submit();
    expect(reply.text).not.toMatch(/profiles|23514|Key/);
    expect(reports[0]?.failures).toEqual([
      {
        stage: 'request',
        name: 'PostgresError',
        code: '23514',
        table: 'profiles',
        constraint: 'profiles_last_names_check',
      },
    ]);
    expect(JSON.parse(lines[0] ?? '')).toEqual(reports[0]);
  });
});
