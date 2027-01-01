import { isSessionOver } from '../../lib/api.ts';
import type { SessionOutcome } from '../../lib/session-command.ts';
import { FIELD_NAMES, type FieldName, fieldOf } from './form.ts';

/** Mensaje de un envío que no terminó, junto al botón. */
export type Notice =
  /** El correo es el de Google: no hay un campo que corregir. */
  | { kind: 'email_taken' }
  | { kind: 'form_rejected'; requestId: string; fields: readonly FieldName[] }
  | { kind: 'rate_limited'; seconds: number | undefined }
  | { kind: 'unreachable' }
  | { kind: 'failed'; requestId?: string };

export type Reply =
  | { kind: 'done' }
  /** El perfil ya existe: otro envío u otro teléfono terminó el paso. */
  | { kind: 'already_done' }
  | { kind: 'signed_out' }
  | { kind: 'phone_taken' }
  | Notice;

export function replyOf(outcome: SessionOutcome<unknown> | { kind: 'no_token' }): Reply {
  if (outcome.kind === 'unreadable' || outcome.kind === 'no_token') return { kind: 'failed' };
  if (outcome.kind !== 'rejected') return { kind: outcome.kind };
  if (isSessionOver(outcome)) return { kind: 'signed_out' };
  const { error, request_id: requestId, retryAfter, fields = [] } = outcome.error;
  switch (error) {
    case 'profile_already_exists':
      return { kind: 'already_done' };
    case 'phone_taken':
    case 'email_taken':
      return { kind: error };
    case 'rate_limited':
      return { kind: error, seconds: retryAfter };
    case 'validation_failed':
      return {
        kind: 'form_rejected',
        requestId,
        fields: FIELD_NAMES.filter((name) => fields.map(fieldOf).includes(name)),
      };
    default:
      return { kind: 'failed', requestId };
  }
}
