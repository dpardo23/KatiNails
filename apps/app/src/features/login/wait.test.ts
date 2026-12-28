import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { secondsLeft, startWait } from './wait.ts';

describe('HU-CUE-003 · Cuenta de la espera', () => {
  const now = new Date('2026-12-28T12:00:00Z').getTime();
  let steady = 0;

  beforeEach(() => {
    steady = 5000;
    vi.useFakeTimers({ now, toFake: ['Date'] });
    vi.spyOn(performance, 'now').mockImplementation(() => steady);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    ['recién empezada', 0, 0, 30],
    ['a la mitad de un segundo', 500, 500, 30],
    ['pasado un segundo', 1000, 1000, 29],
    ['un instante antes del final', 29_999, 29_999, 1],
    ['al final', 30_000, 30_000, 0],
    ['mucho después', 90_000, 90_000, 0],
    ['con la hora del teléfono atrasada un día', -86_400_000, 10_000, 20],
    ['con el teléfono dormido, que para el otro reloj', 25_000, 1000, 5],
  ])('HU-CUE-003 · %s', (_, wallPassed, steadyPassed, left) => {
    const wait = startWait(30);
    vi.setSystemTime(now + wallPassed);
    steady += steadyPassed;
    expect(secondsLeft(wait)).toBe(left);
  });
});
