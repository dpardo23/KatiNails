import type { ApiError } from '@katinails/contracts';
import type { CommandOutcome } from '../../lib/api.ts';

/** Por qué no sirvió el código. */
export type CodeProblem =
  | { kind: 'code_invalid'; attemptsLeft: number }
  /** Venció, se gastó o se agotaron los intentos: hay que pedir otro. */
  | { kind: 'code_unusable' };

/** Mensaje de un envío que no terminó, junto al botón. */
export type Problem =
  | { kind: 'rate_limited'; seconds: number | undefined }
  | { kind: 'form_rejected'; requestId: string }
  /** `isInternal`: la API falló por dentro. Al guardar, el código ya se gastó. */
  | { kind: 'failed'; requestId?: string; isInternal?: boolean }
  | { kind: 'captcha_failed' | 'captcha_unavailable' | 'unreachable' };

export type Reply =
  | { kind: 'done' | 'password_rejected' }
  | { kind: 'too_soon'; seconds: number | undefined }
  | CodeProblem
  | Problem;

function replyToRejection(error: ApiError): Reply {
  const { request_id: requestId, retryAfter: seconds, attemptsLeft, fields = [] } = error;
  switch (error.error) {
    case 'code_invalid':
      if (attemptsLeft === undefined) break;
      return { kind: 'code_invalid', attemptsLeft };
    case 'code_expired':
    case 'code_attempts_exceeded':
      return { kind: 'code_unusable' };
    case 'resend_too_soon':
      return { kind: 'too_soon', seconds };
    case 'rate_limited':
      return { kind: 'rate_limited', seconds };
    case 'captcha_failed':
      return { kind: 'captcha_failed' };
    case 'validation_failed':
      return fields.includes('password')
        ? { kind: 'password_rejected' }
        : { kind: 'form_rejected', requestId };
    case 'internal_error':
      return { kind: 'failed', requestId, isInternal: true };
  }
  return { kind: 'failed', requestId };
}

/** Qué significa para la pantalla el resultado de un envío. Un código inesperado es una falla. */
export function replyOf(outcome: CommandOutcome<object> | { kind: 'no_token' }): Reply {
  switch (outcome.kind) {
    case 'done':
    case 'unreachable':
      return { kind: outcome.kind };
    case 'no_token':
      return { kind: 'captcha_unavailable' };
    case 'unreadable':
      return { kind: 'failed' };
    case 'rejected':
      return replyToRejection(outcome.error);
  }
}
