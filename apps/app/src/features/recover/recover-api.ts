import { passwordResetResponseSchema, verificationCodeRequestSchema } from '@katinails/contracts';
import { sendCommand } from '../../lib/api.ts';
import { hasStoredSession } from '../../lib/session-key.ts';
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

/** Borra la sesión de este dispositivo, que la API ya cerró. Con ella, "/login" no se abriría. */
export async function forgetClosedSession(): Promise<void> {
  if (!hasStoredSession()) return;
  try {
    const { forgetSession, readAccessToken } = await import('../../lib/session.ts');
    const accessToken = await readAccessToken();
    if (accessToken !== undefined) forgetSession(accessToken);
  } catch {
    // La contraseña ya cambió: que quede la sesión vieja no es una falla para mostrar.
  }
}
