import { resendWaitSeconds } from '@katinails/domain';

/** Verificar el correo y recuperar la contraseña llevan cuentas separadas, igual que en la API. */
type CodeKind = 'verification' | 'recovery';

/**
 * Hora del último código enviado, por tipo. Vive en memoria: la pantalla del código y el diálogo
 * siguen la misma cuenta. Al recargar no se sabe, y la API dice cuánto falta si se pide antes de
 * tiempo.
 */
const sentAt: Partial<Record<CodeKind, Date>> = {};

/** Segundos que faltan para pedir otro código. */
export function resendWait(kind: CodeKind = 'verification'): number {
  const sent = sentAt[kind];
  return sent ? resendWaitSeconds(sent, new Date()) : 0;
}

/** Empieza la cuenta: entera después de un envío, o con los segundos que dijo la API. */
export function startResendWait(seconds?: number, kind: CodeKind = 'verification'): void {
  const now = new Date();
  const whole = resendWaitSeconds(now, now);
  sentAt[kind] = new Date(now.getTime() - (whole - (seconds ?? whole)) * 1000);
}
