import type { EmailVerificationPayload } from './email-verification.ts';

export const PASSWORD_RESET_REQUESTED = 'password_reset_requested';

export interface PasswordResetEvent {
  event: typeof PASSWORD_RESET_REQUESTED;
  payload: EmailVerificationPayload;
}

/** Evento del outbox de cada código para recuperar la contraseña. */
export function passwordResetRequested(payload: EmailVerificationPayload): PasswordResetEvent {
  return { event: PASSWORD_RESET_REQUESTED, payload };
}
