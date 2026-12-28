/** Horas sin fallos para que un contador vuelva a cero. */
export const SIGN_IN_FAILURES_RESET_HOURS = 1;
/** Segundos de espera según los fallos seguidos: la posición 5 es el 5.º fallo. */
const WAIT_SECONDS = [0, 0, 0, 0, 0, 30, 60, 120, 300];
const MAX_WAIT_SECONDS = 900;

/** Fallos seguidos de un correo o de una IP. */
export interface SignInFailures {
  failures: number;
  lastFailedAt: Date;
}

/** Segundos que faltan para intentar de nuevo. Nunca más que la espera de ese fallo, aunque los relojes difieran. */
export function signInWaitSeconds(counter: SignInFailures | undefined, now: Date): number {
  if (!counter) return 0;
  const fullWait = WAIT_SECONDS[counter.failures] ?? MAX_WAIT_SECONDS;
  const elapsedSeconds = (now.getTime() - counter.lastFailedAt.getTime()) / 1000;
  return Math.min(fullWait, Math.max(0, Math.ceil(fullWait - elapsedSeconds)));
}

/** Contador que se guarda después de un fallo. */
export function failuresAfter(counter: SignInFailures | undefined, now: Date): SignInFailures {
  const resetAt = now.getTime() - SIGN_IN_FAILURES_RESET_HOURS * 60 * 60 * 1000;
  const isActive = counter && counter.lastFailedAt.getTime() > resetAt;
  return { failures: isActive ? counter.failures + 1 : 1, lastFailedAt: now };
}
