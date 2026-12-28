import { useSyncExternalStore } from 'react';

/** Menos de un segundo: así la cuenta no se salta números. */
const TICK_MS = 250;

function subscribe(onTick: () => void) {
  const timer = setInterval(onTick, TICK_MS);
  return () => {
    clearInterval(timer);
  };
}

/** Segundos que faltan en una cuenta. Dibuja solo cuando cambia el número. */
export const useSecondsLeft = (read: () => number): number => useSyncExternalStore(subscribe, read);
