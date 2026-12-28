import { expect, it } from 'vitest';
import { startAttempt } from './sign-in-attempt.ts';

it('HU-CUE-003 · solo el último envío de la pestaña sigue vigente', () => {
  const isFirstLatest = startAttempt();
  expect(isFirstLatest()).toBe(true);
  const isSecondLatest = startAttempt();
  expect(isFirstLatest()).toBe(false);
  expect(isSecondLatest()).toBe(true);
});
