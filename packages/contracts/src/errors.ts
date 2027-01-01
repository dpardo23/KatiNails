import { z } from 'zod/mini';

/** Códigos estables de la API. La app elige el texto según el código. */
export const API_ERROR_CODES = [
  'validation_failed',
  'unauthorized',
  'session_expired',
  'invalid_credentials',
  'google_email_unverified',
  'forbidden',
  'mfa_required',
  'email_taken',
  'phone_taken',
  'profile_already_exists',
  'email_already_verified',
  'legal_version_outdated',
  'code_invalid',
  'code_expired',
  'code_attempts_exceeded',
  'resend_too_soon',
  'captcha_failed',
  'rate_limited',
  'idempotency_key_reused',
  'request_in_progress',
  'origin_not_allowed',
  'payload_too_large',
  'not_found',
  'internal_error',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** Cuerpo de toda respuesta de error. */
export const apiErrorSchema = z.object({
  error: z.enum(API_ERROR_CODES),
  request_id: z.uuid(),
  /** Campos con error, solo en `validation_failed`. */
  fields: z.optional(z.array(z.string())),
  /** Segundos de espera, solo en `rate_limited` y `resend_too_soon`. */
  retryAfter: z.optional(z.int().check(z.positive())),
  /** Intentos que le quedan al código, solo en `code_invalid`. */
  attemptsLeft: z.optional(z.int().check(z.positive())),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
