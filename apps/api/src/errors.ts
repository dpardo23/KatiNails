import type { ApiErrorCode } from '@katinails/contracts';

const STATUS = {
  validation_failed: 400,
  captcha_failed: 400,
  unauthorized: 401,
  forbidden: 403,
  mfa_required: 403,
  origin_not_allowed: 403,
  not_found: 404,
  email_taken: 409,
  idempotency_key_reused: 409,
  request_in_progress: 409,
  payload_too_large: 413,
  rate_limited: 429,
  internal_error: 500,
} as const satisfies Record<ApiErrorCode, number>;

interface ErrorDetails {
  fields?: string[];
  retryAfter?: number;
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

/** Falla de un servicio externo. Solo lleva un código: nunca lo que el servicio respondió. */
export class ServiceError extends Error {
  override readonly name = 'ServiceError';
  readonly code: string;

  constructor(service: 'auth' | 'turnstile' | 'mail', reason: string) {
    super(`${service}:${reason}`);
    this.code = `${service}:${reason}`;
  }
}
