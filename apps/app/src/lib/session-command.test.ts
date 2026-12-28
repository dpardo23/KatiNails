import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendWithSession } from './session-command.ts';
import { tokenFor } from './testing-browser.ts';

const renewAccessToken = vi.hoisted(() => vi.fn<() => Promise<string | undefined>>());
vi.mock('./session.ts', () => ({ renewAccessToken }));

/** Token de la misma cuenta, ya renovado. */
const RENEWED = `${tokenFor('ana')}-nueva`;

describe('HU-CUE-004 · Sesión vencida en medio de una acción', () => {
  const request = vi.fn<typeof fetch>();
  const answer = (error?: string) => {
    const body = error === undefined ? {} : { error, request_id: crypto.randomUUID() };
    request.mockResolvedValueOnce(Response.json(body, { status: error === undefined ? 200 : 401 }));
  };
  const send = () =>
    sendWithSession(
      {
        path: '/x',
        body: '{"code":"482913"}',
        key: 'llave',
        schema: { safeParse: (data) => ({ success: true, data }) },
      },
      tokenFor('ana'),
    );
  /** Token y llave de cada envío. */
  const sent = () =>
    request.mock.calls.map(([, init]) => {
      const headers = new Headers(init?.headers);
      return [headers.get('authorization'), headers.get('idempotency-key'), init?.body];
    });
  const first = [`Bearer ${tokenFor('ana')}`, 'llave', '{"code":"482913"}'];
  const second = [`Bearer ${RENEWED}`, 'llave', '{"code":"482913"}'];

  beforeEach(() => {
    vi.stubGlobal('fetch', request);
    renewAccessToken.mockResolvedValue(RENEWED);
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it('HU-CUE-004 · renueva y repite con la misma llave', async () => {
    answer('session_expired');
    answer();
    await expect(send()).resolves.toMatchObject({
      outcome: { kind: 'done' },
      accessToken: RENEWED,
    });
    expect(sent()).toEqual([first, second]);
  });

  it.each(['session_expired', 'unauthorized'])(
    'HU-CUE-004 · si la segunda respuesta es %s, no repite más',
    async (error) => {
      answer('session_expired');
      answer(error);
      await expect(send()).resolves.toMatchObject({
        outcome: { kind: 'rejected', error: { error } },
        accessToken: RENEWED,
      });
      expect(sent()).toEqual([first, second]);
      expect(renewAccessToken).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ['la renovación es rechazada', undefined],
    ['la sesión guardada ya es de otra cuenta', tokenFor('bea')],
  ])('HU-CUE-004 · si %s, no repite', async (_case, renewed) => {
    renewAccessToken.mockResolvedValue(renewed);
    answer('session_expired');
    await expect(send()).resolves.toMatchObject({
      outcome: { kind: 'rejected', error: { error: 'session_expired' } },
      accessToken: tokenFor('ana'),
    });
    expect(sent()).toEqual([first]);
  });

  it('HU-CUE-004 · sin red para renovarla es una falla de conexión', async () => {
    renewAccessToken.mockRejectedValue(new Error('sin red'));
    answer('session_expired');
    await expect(send()).resolves.toMatchObject({ outcome: { kind: 'unreachable' } });
    expect(sent()).toEqual([first]);
  });

  it('HU-CUE-004 · con unauthorized no renueva', async () => {
    answer('unauthorized');
    await expect(send()).resolves.toMatchObject({ outcome: { error: { error: 'unauthorized' } } });
    expect(renewAccessToken).not.toHaveBeenCalled();
    expect(sent()).toEqual([first]);
  });
});
