// cspell:ignore googleusercontent
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashHex } from './hash.ts';

interface FakeScript {
  src?: string;
  onload?: () => void;
  onerror?: () => void;
  remove: () => void;
}

const CLIENT_ID = 'prueba.apps.googleusercontent.com';
const initialize = vi.fn<(options: Record<string, unknown>) => void>();
let scripts: FakeScript[];

/** El navegador, con lo justo para cargar el script. */
function stubBrowser(google: unknown) {
  scripts = [];
  vi.stubGlobal('window', { google });
  vi.stubGlobal('document', {
    createElement: () => ({ remove: vi.fn() }),
    head: { append: (script: FakeScript) => scripts.push(script) },
  });
}

describe('HU-CUE-005 · Biblioteca de Google', () => {
  let identity: typeof import('./google-identity.ts');

  beforeEach(async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', CLIENT_ID);
    initialize.mockClear();
    stubBrowser({ accounts: { id: { initialize } } });
    vi.resetModules();
    identity = await import('./google-identity.ts');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  async function load() {
    const loaded = identity.loadGoogle();
    scripts.at(-1)?.onload?.();
    await loaded;
    return initialize.mock.calls[0]?.[0] as {
      nonce: string;
      callback: (response: { credential: string }) => void;
    };
  }

  it('HU-CUE-005 · Permisos mínimos', async () => {
    await load();
    // La biblioteca pide solo `openid`, `email` y `profile` si nadie le agrega permisos.
    expect(initialize.mock.calls).toEqual([
      [
        {
          client_id: CLIENT_ID,
          nonce: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
          callback: expect.any(Function) as () => void,
        },
      ],
    ]);
    expect(scripts.map(({ src }) => src)).toEqual(['https://accounts.google.com/gsi/client']);
  });

  it('HU-CUE-005 · se carga y se configura una sola vez', async () => {
    await load();
    await identity.loadGoogle();
    expect(scripts).toHaveLength(1);
    expect(initialize).toHaveBeenCalledTimes(1);
  });

  it('HU-CUE-005 · se prepara en tareas separadas, para que la página responda entre una y otra', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const onLoaded = vi.fn();
    // La huella se calcula fuera de la página: esperarla deja terminar la tarea en curso.
    const pause = async () => {
      while (vi.getTimerCount() === 0) await hashHex('SHA-256', '');
    };
    void identity.loadGoogle().then(onLoaded);
    scripts[0]?.onload?.();
    await pause();
    expect(initialize).not.toHaveBeenCalled();
    vi.runAllTimers();
    await pause();
    expect(initialize).toHaveBeenCalledTimes(1);
    expect(onLoaded).not.toHaveBeenCalled();
    vi.runAllTimers();
    await vi.waitFor(() => {
      expect(onLoaded).toHaveBeenCalledTimes(1);
    });
  });

  it('HU-CUE-005 · entrega el token y el nonce en claro a la pantalla que se ve', async () => {
    const { nonce, callback } = await load();
    const previous = vi.fn();
    const current = vi.fn<(credential: { idToken: string; nonce: string }) => void>();
    const stopPrevious = identity.onGoogleCredential(previous);
    const stop = identity.onGoogleCredential(current);
    // La pantalla anterior se quita después de que aparece la nueva.
    stopPrevious();
    callback({ credential: 'token' });
    expect(previous).not.toHaveBeenCalled();
    const received = current.mock.calls[0]?.[0];
    expect(received?.idToken).toBe('token');
    expect(await hashHex('SHA-256', received?.nonce ?? '')).toBe(nonce);
    stop();
    callback({ credential: 'otro' });
    expect(current).toHaveBeenCalledTimes(1);
  });

  it.each(['onerror', 'onload'] as const)(
    'HU-CUE-005 · si no carga (%s), la próxima vez lo intenta de nuevo',
    async (event) => {
      stubBrowser(undefined);
      const failed = identity.loadGoogle();
      scripts[0]?.[event]?.();
      await expect(failed).rejects.toThrow('Google no cargó');
      window.google = { accounts: { id: { initialize, renderButton: vi.fn() } } };
      await load();
      expect(scripts).toHaveLength(2);
      expect(initialize).toHaveBeenCalledTimes(1);
    },
  );
});
