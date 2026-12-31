import { isSessionOver } from '../../lib/api.ts';
import type { SessionOutcome } from '../../lib/session-command.ts';

/** Lo que la persona tiene que saber cuando la aceptación no quedó registrada. */
export type Notice =
  /** Se publicó otra versión mientras leía. */
  | { kind: 'outdated' }
  | { kind: 'rate_limited'; seconds: number | undefined }
  | { kind: 'failed'; requestId?: string };

/** `signed_out`: hay que entrar de nuevo. Lo pide el diálogo de sesión vencida. */
export type Reply = { kind: 'done' } | { kind: 'signed_out' } | Notice;

export function replyOf(outcome: SessionOutcome<unknown>): Reply {
  if (outcome.kind === 'done' || outcome.kind === 'signed_out') return { kind: outcome.kind };
  if (outcome.kind !== 'rejected') return { kind: 'failed' };
  if (isSessionOver(outcome)) return { kind: 'signed_out' };
  const { error, request_id: requestId, retryAfter } = outcome.error;
  if (error === 'legal_version_outdated') return { kind: 'outdated' };
  if (error === 'rate_limited') return { kind: 'rate_limited', seconds: retryAfter };
  return { kind: 'failed', requestId };
}
