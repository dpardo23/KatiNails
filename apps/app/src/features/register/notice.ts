import type { ApiErrorCode } from '@katinails/contracts';
import { retryMinutes } from '../../lib/api.ts';

/** Mensaje de un envío que no terminó, junto al botón. */
export type Notice =
  | { kind: 'rate_limited'; minutes: number }
  | { kind: 'failed'; requestId?: string }
  | { kind: 'form_rejected'; requestId: string }
  | {
      kind:
        | 'captcha_failed'
        | 'captcha_unavailable'
        | 'request_in_progress'
        | 'request_changed'
        | 'unreachable'
        | 'session_failed';
    };

interface Rejection {
  error: ApiErrorCode;
  request_id: string;
  retryAfter?: number | undefined;
}

/** Mensaje de un rechazo de la API que no es de un campo. Un código inesperado es una falla. */
export function noticeOf({ error, request_id: requestId, retryAfter }: Rejection): Notice {
  switch (error) {
    case 'rate_limited':
      return { kind: 'rate_limited', minutes: retryMinutes(retryAfter) };
    case 'validation_failed':
      return { kind: 'form_rejected', requestId };
    case 'captcha_failed':
    case 'request_in_progress':
      return { kind: error };
    case 'idempotency_key_reused':
      return { kind: 'request_changed' };
    default:
      return { kind: 'failed', requestId };
  }
}
