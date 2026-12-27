import { useSyncExternalStore } from 'react';
import { resendWait } from './resend-wait.ts';

/** Menos de un segundo: así la cuenta no se salta números. */
const TICK_MS = 250;

function subscribe(onTick: () => void) {
  const timer = setInterval(onTick, TICK_MS);
  return () => {
    clearInterval(timer);
  };
}

/** Segundos que faltan para pedir otro código. Dibuja solo cuando cambia el número. */
export const useResendWait = (): number => useSyncExternalStore(subscribe, () => resendWait());
