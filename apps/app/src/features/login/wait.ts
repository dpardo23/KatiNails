interface Clocks {
  /** La hora del teléfono: sigue con el teléfono dormido, pero la persona puede cambiarla. */
  wall: number;
  /** Tiempo desde que se abrió la página: nadie lo cambia, pero puede parar con el teléfono dormido. */
  steady: number;
}

/** Espera que pidió la API, y cuándo empezó. */
export interface Wait {
  seconds: number;
  since: Clocks;
}

const readClocks = (): Clocks => ({ wall: Date.now(), steady: performance.now() });

export const startWait = (seconds: number): Wait => ({ seconds, since: readClocks() });

/**
 * Segundos que faltan. Vale el reloj que más avanzó, así la espera nunca se alarga. Si termina antes
 * de tiempo no pasa nada: la API responde cuánto falta.
 */
export function secondsLeft({ seconds, since }: Wait): number {
  const now = readClocks();
  const elapsed = Math.max(now.wall - since.wall, now.steady - since.steady) / 1000;
  return Math.max(0, Math.ceil(seconds - elapsed));
}
