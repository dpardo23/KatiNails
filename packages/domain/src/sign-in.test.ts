import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { failuresAfter, signInWaitSeconds } from './sign-in.ts';

const lastFailedAt = new Date('2026-12-27T14:00:00Z');
const after = (seconds: number) => new Date(lastFailedAt.getTime() + seconds * 1000);
const waitAt = (failures: number, seconds: number) =>
  signInWaitSeconds({ failures, lastFailedAt }, after(seconds));

// Pasan un poco de la tabla y de la espera más larga, para probar también los dos lados.
const failuresCount = fc.integer({ min: 1, max: 15 });
const elapsed = fc
  .integer({ min: -60_000, max: 960_000 })
  .map((milliseconds) => milliseconds / 1000);

describe('HU-CUE-003 · espera para intentar de nuevo', () => {
  test.each([
    [1, 0],
    [2, 0],
    [3, 0],
    [4, 0],
    [5, 30],
    [6, 60],
    [7, 120],
    [8, 300],
    [9, 900],
    [10, 900],
    [12, 900],
  ])('HU-CUE-003 · Tabla de esperas en el dominio: con %i fallos, %i s', (failures, wait) => {
    expect(waitAt(failures, 0)).toBe(wait);
  });

  test('HU-CUE-003 · Sin fallos no hay espera', () => {
    expect(signInWaitSeconds(undefined, lastFailedAt)).toBe(0);
  });

  test.each([
    [-5, 30],
    [10, 20],
    [29, 1],
    [29.999, 1],
    [30, 0],
    [31, 0],
  ])('HU-CUE-003 · Con 5 fallos, a los %d s faltan %i', (seconds, wait) => {
    expect(waitAt(5, seconds)).toBe(wait);
  });

  test('HU-CUE-003 · La espera es siempre un entero de 0 a 900', () => {
    fc.assert(
      fc.property(failuresCount, elapsed, (failures, seconds) => {
        const wait = waitAt(failures, seconds);
        return Number.isInteger(wait) && wait >= 0 && wait <= 900;
      }),
    );
  });

  test('HU-CUE-003 · Con más fallos nunca espera menos', () => {
    fc.assert(
      fc.property(failuresCount, fc.nat({ max: 10 }), elapsed, (failures, more, seconds) => {
        return waitAt(failures + more, seconds) >= waitAt(failures, seconds);
      }),
    );
  });

  test('HU-CUE-003 · Con el tiempo la espera nunca crece', () => {
    fc.assert(
      fc.property(failuresCount, elapsed, fc.nat({ max: 960 }), (failures, seconds, more) => {
        return waitAt(failures, seconds + more) <= waitAt(failures, seconds);
      }),
    );
  });
});

describe('HU-CUE-003 · contador después de un fallo', () => {
  test('HU-CUE-003 · El primer fallo empieza en 1', () => {
    expect(failuresAfter(undefined, lastFailedAt)).toEqual({ failures: 1, lastFailedAt });
  });

  test.each([
    [31, 6],
    [3599.999, 6],
    [3600, 1],
    [3660, 1],
  ])(
    'HU-CUE-003 · Con 5 fallos y otro a los %d s, el contador queda en %i',
    (seconds, failures) => {
      const now = after(seconds);
      expect(failuresAfter({ failures: 5, lastFailedAt }, now)).toEqual({
        failures,
        lastFailedAt: now,
      });
    },
  );
});
