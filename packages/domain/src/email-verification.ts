import { DomainError } from './domain-error.ts';
import type { Locale } from './registration.ts';

export const VERIFICATION_CODE_LENGTH = 6;
export const VERIFICATION_CODE_LIFETIME_MINUTES = 10;
/** Pedidos de un código nuevo por hora y cada 24 h. El código del registro no cuenta. */
export const VERIFICATION_CODES_PER_HOUR = 5;
export const VERIFICATION_CODES_PER_DAY = 10;
export const EMAIL_VERIFICATION_REQUESTED = 'email_verification_requested';
const MAX_ATTEMPTS = 5;
export const RESEND_WAIT_SECONDS = 60;

/** Datos del evento que pide enviar un código. */
export interface EmailVerificationPayload {
  accountId: string;
  email: string;
  locale: Locale;
  /** Id de la fila del código. */
  codeId: string;
  /** Código cifrado. Se borra al cerrar el evento. */
  sealedCode: string;
  /** Fecha ISO. */
  expiresAt: string;
}

export interface EmailVerificationEvent {
  event: typeof EMAIL_VERIFICATION_REQUESTED;
  payload: EmailVerificationPayload;
}

interface StoredCode {
  /** Intentos incorrectos. */
  attempts: number;
  expiresAt: Date;
}

/** `attempts` es el total que se guarda. No sale en la respuesta. */
export type CodeAttempt =
  | { result: 'verified' | 'code_expired' }
  | { result: 'code_invalid'; attempts: number; attemptsLeft: number }
  | { result: 'code_attempts_exceeded'; attempts: number };

/** Resultado de un intento. Un código agotado o vencido no sirve ni suma, aunque sea el correcto. */
export function checkCodeAttempt(code: StoredCode, matches: boolean, now: Date): CodeAttempt {
  const exhausted = { result: 'code_attempts_exceeded', attempts: MAX_ATTEMPTS } as const;
  if (code.attempts >= MAX_ATTEMPTS) return exhausted;
  if (now >= code.expiresAt) return { result: 'code_expired' };
  if (matches) return { result: 'verified' };

  const attempts = code.attempts + 1;
  if (attempts === MAX_ATTEMPTS) return exhausted;
  return { result: 'code_invalid', attempts, attemptsLeft: MAX_ATTEMPTS - attempts };
}

/** Segundos que faltan para pedir otro código. Nunca más de 60, aunque los relojes difieran. */
export function resendWaitSeconds(lastSentAt: Date, now: Date): number {
  const elapsedSeconds = (now.getTime() - lastSentAt.getTime()) / 1000;
  const wait = Math.ceil(RESEND_WAIT_SECONDS - elapsedSeconds);
  return Math.min(RESEND_WAIT_SECONDS, Math.max(0, wait));
}

/** Regla para reservar o comprar. Lanza `email_not_verified` si el correo está sin verificar. */
export function assertEmailVerified(account: { emailVerifiedAt: Date | null }): void {
  if (account.emailVerifiedAt === null) throw new DomainError('email_not_verified');
}

/** Evento del outbox de cada código nuevo: el del registro y los que se piden después. */
export function emailVerificationRequested(
  payload: EmailVerificationPayload,
): EmailVerificationEvent {
  return { event: EMAIL_VERIFICATION_REQUESTED, payload };
}

/** Idioma de un correo o aviso: el de la cuenta, o español si no eligió (RF-GEN-005, regla 5). */
export function messageLocale(accountLocale: Locale | null): Locale {
  return accountLocale ?? 'es';
}
