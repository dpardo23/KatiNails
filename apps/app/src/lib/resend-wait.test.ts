import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('HU-CUE-002 · Espera para pedir otro código', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ now: new Date('2026-12-24T12:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sin un envío conocido no hay que esperar', async () => {
    const { resendWait } = await import('./resend-wait.ts');
    expect(resendWait()).toBe(0);
  });

  it.each([
    [undefined, 0, 60],
    [undefined, 20, 40],
    [undefined, 60, 0],
    [30, 0, 30],
    [30, 29, 1],
    [30, 30, 0],
  ])('con %s s de la API y %s s pasados, faltan %s s', async (seconds, passed, left) => {
    const { resendWait, startResendWait } = await import('./resend-wait.ts');
    startResendWait(seconds);
    vi.advanceTimersByTime(passed * 1000);
    expect(resendWait()).toBe(left);
  });

  it('HU-CUE-006 · recuperar la contraseña no hace esperar a la verificación', async () => {
    const { resendWait, startResendWait } = await import('./resend-wait.ts');
    startResendWait(undefined, 'recovery');
    expect(resendWait('recovery')).toBe(60);
    expect(resendWait()).toBe(0);
  });
});
