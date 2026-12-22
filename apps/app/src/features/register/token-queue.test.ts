import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TokenQueue } from './token-queue.ts';

describe('HU-CUE-001 · Ficha de Turnstile', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('entrega cada ficha una sola vez', async () => {
    const tokens = new TokenQueue();
    tokens.offer('t1');
    await expect(tokens.take(10)).resolves.toBe('t1');
    const second = tokens.take(10);
    tokens.offer('t2');
    await expect(second).resolves.toBe('t2');
  });

  it('deja de esperar cuando se acaba el tiempo o Turnstile falla', async () => {
    const tokens = new TokenQueue();
    const late = tokens.take(10);
    vi.advanceTimersByTime(10);
    await expect(late).resolves.toBeNull();
    const failed = tokens.take(10);
    tokens.fail();
    await expect(failed).resolves.toBeNull();
  });

  it('no entrega una ficha vencida', async () => {
    const tokens = new TokenQueue();
    tokens.offer('vieja');
    tokens.discard();
    const next = tokens.take(10);
    tokens.offer('nueva');
    await expect(next).resolves.toBe('nueva');
  });
});
