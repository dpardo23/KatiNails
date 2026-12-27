import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendVerification } from './verification-api.ts';

const readAccessToken = vi.hoisted(() => vi.fn<() => Promise<string | undefined>>());
vi.mock('../../lib/session.ts', () => ({ readAccessToken }));

describe('HU-CUE-002 · Envío con la sesión', () => {
  const request = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', request);
    vi.stubEnv('VITE_API_URL', 'https://api.example');
    readAccessToken.mockResolvedValue('token');
  });
  afterEach(() => {
    request.mockReset();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each([
    ['verify', '/email-verifications', { emailVerified: true }],
    ['resend', '/email-verification-codes', {}],
  ] as const)('%s va a %s', async (command, path, answer) => {
    request.mockResolvedValue(Response.json(answer));
    const outcome = await sendVerification(command, '{}', 'llave');
    expect(outcome).toMatchObject({ kind: 'done', response: answer });
    expect(request.mock.calls[0]?.[0]).toBe(`https://api.example${path}`);
  });

  it('sin sesión no llama a la API', async () => {
    readAccessToken.mockResolvedValue(undefined);
    await expect(sendVerification('verify', '{}', 'k')).resolves.toEqual({ kind: 'signed_out' });
    expect(request).not.toHaveBeenCalled();
  });

  it('si no se pudo leer la sesión, avisa que no hubo conexión', async () => {
    readAccessToken.mockRejectedValue(new Error('sin red'));
    await expect(sendVerification('verify', '{}', 'k')).resolves.toEqual({ kind: 'unreachable' });
  });
});
