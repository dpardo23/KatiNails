import { resendWaitSeconds } from '@katinails/domain';

/**
 * Hora del último código enviado. Vive en memoria: la pantalla del código y el diálogo siguen la
 * misma cuenta. Al recargar no se sabe, y la API dice cuánto falta si se pide antes de tiempo.
 */
let sentAt: Date | undefined;

/** Segundos que faltan para pedir otro código. */
export const resendWait = (now = new Date()): number =>
  sentAt ? resendWaitSeconds(sentAt, now) : 0;

/** Empieza la cuenta: entera después de un envío, o con los segundos que dijo la API. */
export function startResendWait(seconds?: number): void {
  const now = new Date();
  const whole = resendWaitSeconds(now, now);
  sentAt = new Date(now.getTime() - (whole - (seconds ?? whole)) * 1000);
}
