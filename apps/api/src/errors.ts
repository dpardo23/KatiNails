import type { ApiError as ApiErrorBody, ApiErrorCode } from '@katinails/contracts';

const STATUS = {
  validation_failed: 400,
  captcha_failed: 400,
  unauthorized: 401,
  session_expired: 401,
  invalid_credentials: 401,
  forbidden: 403,
  mfa_required: 403,
  origin_not_allowed: 403,
  not_found: 404,
  email_taken: 409,
  phone_taken: 409,
  profile_already_exists: 409,
  email_already_verified: 409,
  legal_version_outdated: 409,
  idempotency_key_reused: 409,
  request_in_progress: 409,
  code_expired: 410,
  code_attempts_exceeded: 410,
  payload_too_large: 413,
  code_invalid: 422,
  google_email_unverified: 422,
  rate_limited: 429,
  resend_too_soon: 429,
  internal_error: 500,
} as const satisfies Record<ApiErrorCode, number>;

interface ErrorDetails {
  fields?: string[];
  retryAfter?: number;
  attemptsLeft?: number;
}

/** Error previsto: su código y sus detalles llegan a la persona. */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly code: ApiErrorCode;
  readonly details: ErrorDetails;

  constructor(code: ApiErrorCode, details: ErrorDetails = {}) {
    super(code);
    this.code = code;
    this.details = details;
  }

  get status() {
    return STATUS[this.code];
  }
}

/** Cuerpo de la respuesta de un error. */
export const errorBody = ({ code, details }: ApiError, requestId: string): ApiErrorBody => ({
  error: code,
  request_id: requestId,
  ...details,
});

/** Falla de un servicio externo. Solo lleva un código: nunca lo que el servicio respondió. */
export class ServiceError extends Error {
  override readonly name = 'ServiceError';
  readonly code: string;

  constructor(service: 'auth' | 'google' | 'turnstile' | 'mail', reason: string) {
    super(`${service}:${reason}`);
    this.code = `${service}:${reason}`;
  }
}
