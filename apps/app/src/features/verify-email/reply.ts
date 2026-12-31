import type { ApiError } from '@katinails/contracts';
import type { SessionOutcome } from '../../lib/session-command.ts';

/** Lo que la persona tiene que saber cuando un envío no sale bien. */
export type Problem =
  | { kind: 'code_invalid'; attemptsLeft: number }
  /** Venció o se agotaron los intentos: hay que pedir otro. */
  | { kind: 'code_unusable' }
  | { kind: 'rate_limited'; seconds: number | undefined }
  | { kind: 'unreachable' }
  | { kind: 'failed'; requestId?: string };

export type Reply =
  | { kind: 'done' | 'already_verified' }
  /** Hay que entrar de nuevo: lo pide el diálogo de sesión vencida. */
  | { kind: 'signed_out' }
  | { kind: 'too_soon'; seconds: number | undefined }
  | Problem;

function replyToRejection(error: ApiError): Reply {
  const { request_id: requestId, retryAfter, attemptsLeft } = error;
  switch (error.error) {
    case 'email_already_verified':
      return { kind: 'already_verified' };
    case 'code_invalid':
      if (attemptsLeft === undefined) break;
      return { kind: 'code_invalid', attemptsLeft };
    case 'code_expired':
    case 'code_attempts_exceeded':
      return { kind: 'code_unusable' };
    case 'resend_too_soon':
      return { kind: 'too_soon', seconds: retryAfter };
    case 'rate_limited':
      return { kind: 'rate_limited', seconds: retryAfter };
    case 'session_expired':
    case 'unauthorized':
      return { kind: 'signed_out' };
  }
  return { kind: 'failed', requestId };
}

/** Qué significa para la pantalla el resultado de un envío. Un código inesperado es una falla. */
export function replyOf(outcome: SessionOutcome<object>): Reply {
  switch (outcome.kind) {
    case 'done':
    case 'unreachable':
    case 'signed_out':
      return { kind: outcome.kind };
    case 'unreadable':
      return { kind: 'failed' };
    case 'rejected':
      return replyToRejection(outcome.error);
  }
}
