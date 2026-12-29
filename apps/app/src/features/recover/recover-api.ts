import { passwordResetResponseSchema, verificationCodeRequestSchema } from '@katinails/contracts';
import { sendCommand } from '../../lib/api.ts';
import { discardDraft } from '../../lib/draft.ts';
import { closeSession } from '../../lib/logout.ts';
import { hasStoredSession } from '../../lib/session-key.ts';
import { rememberDeparture, tabAccount } from '../../lib/tab-account.ts';
import type { RecoverValues } from './form.ts';

/**
 * Pide un código. Cada pedido estrena llave: repetirla daría por enviado un correo que no sale. La API
 * ya frena los pedidos seguidos con `resend_too_soon`.
 */
export const requestCode = (email: string, turnstileToken: string) =>
  sendCommand({
    path: '/password-resets',
    body: JSON.stringify({ email, turnstileToken }),
    key: crypto.randomUUID(),
    // La respuesta es un objeto vacío, como la del código de verificación.
    schema: verificationCodeRequestSchema,
  });

/** Cuerpo de `POST /password-resets/confirm`. El orden es fijo: los mismos datos dan el mismo texto. */
export const toPasswordReset = (
  { email, code, password }: RecoverValues,
  turnstileToken: string,
): string => JSON.stringify({ email, code, password, turnstileToken });

export const sendPasswordReset = (body: string, key: string) =>
  sendCommand({
    path: '/password-resets/confirm',
    body,
    key,
    schema: passwordResetResponseSchema,
  });

/**
 * Cierra la sesión de este dispositivo: puede ser de otra cuenta. "/login" solo dice que la contraseña
 * cambió, así que no queda anotado cómo terminó.
 */
export function forgetClosedSession(): void {
  const isStored = hasStoredSession();
  // Si venció, lo escrito espera a que entre la misma cuenta.
  if (isStored) discardDraft();
  if (isStored || tabAccount() !== undefined) closeSession();
  rememberDeparture(undefined);
}
