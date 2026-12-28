import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetClosedSession } from './recover-api.ts';

const hasStoredSession = vi.hoisted(() => vi.fn<() => boolean>());
const readAccessToken = vi.hoisted(() => vi.fn<() => Promise<string | undefined>>());
const forgetSession = vi.hoisted(() => vi.fn<(accessToken: string) => void>());
vi.mock('../../lib/session-key.ts', () => ({ hasStoredSession }));
vi.mock('../../lib/session.ts', () => ({ readAccessToken, forgetSession }));

describe('HU-CUE-006 · Sesión guardada al cambiar la contraseña', () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it('HU-CUE-006 · la borra de este dispositivo', async () => {
    hasStoredSession.mockReturnValue(true);
    readAccessToken.mockResolvedValue('token');
    await forgetClosedSession();
    expect(forgetSession).toHaveBeenCalledExactlyOnceWith('token');
  });

  it('HU-CUE-006 · sin sesión guardada no la busca', async () => {
    hasStoredSession.mockReturnValue(false);
    await forgetClosedSession();
    expect(readAccessToken).not.toHaveBeenCalled();
  });

  it('HU-CUE-006 · si no se puede leer, el cambio de contraseña termina igual', async () => {
    hasStoredSession.mockReturnValue(true);
    readAccessToken.mockRejectedValue(new Error('sin red'));
    await expect(forgetClosedSession()).resolves.toBeUndefined();
    expect(readAccessToken).toHaveBeenCalledOnce();
    expect(forgetSession).not.toHaveBeenCalled();
  });
});
