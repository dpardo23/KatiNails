import {
  EMAIL_VERIFICATION_REQUESTED,
  type EmailVerificationPayload,
  LOCALES,
  messageLocale,
  PASSWORD_RESET_REQUESTED,
} from '@katinails/domain';
import { HMAC_SHA_256 } from '../crypto.ts';
import type { EmailCodeKind, EmailCodes } from '../email-codes.ts';
import type { Mail, Mailer } from '../ports/mailer.ts';
import type { OutboxReader } from '../ports/pending-events.ts';
import type { RequestTrace } from '../request-trace.ts';
import { codeMail } from './code-mail.ts';

export interface DispatchDependencies {
  outbox: OutboxReader;
  codes: EmailCodes;
  mailer: Mailer;
}

export interface DispatchRequest {
  id: number;
  nonce: string;
}

type DiscardReason = 'code_replaced' | 'code_missing' | 'code_expired' | 'code_unreadable';
type DispatchResult = 'sent' | 'ignored' | 'unknown_event' | DiscardReason;

/** Código que envía cada evento. */
const CODE_KINDS = new Map<string, EmailCodeKind>([
  [EMAIL_VERIFICATION_REQUESTED, 'email_verification'],
  [PASSWORD_RESET_REQUESTED, 'password_reset'],
]);

const encoder = new TextEncoder();

/** Compara en tiempo constante, con una llave que solo vive en esta llamada. */
async function isSameNonce(stored: string, received: string): Promise<boolean> {
  const key = await crypto.subtle.generateKey(HMAC_SHA_256, false, ['sign', 'verify']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(stored));
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode(received));
}

async function prepareMail(
  id: number,
  kind: EmailCodeKind,
  payload: Partial<Record<keyof EmailVerificationPayload, unknown>>,
  codes: EmailCodes,
  trace: RequestTrace,
): Promise<Mail | DiscardReason> {
  const { email, codeId, sealedCode, expiresAt } = payload;
  // Los eventos anteriores a los códigos solo traen la cuenta, el correo y el idioma.
  if (
    typeof email !== 'string' ||
    typeof codeId !== 'string' ||
    typeof sealedCode !== 'string' ||
    typeof expiresAt !== 'string'
  ) {
    return 'code_missing';
  }
  // Una fecha que no se entiende cuenta como vencida.
  if (!(Date.now() < Date.parse(expiresAt))) return 'code_expired';

  let code: string;
  try {
    code = await codes.open(kind, codeId, email, sealedCode);
  } catch (error) {
    trace.fail('open_code', error);
    return 'code_unreadable';
  }
  const locale = LOCALES.find((known) => known === payload.locale) ?? null;
  return {
    to: email,
    ...codeMail(kind, messageLocale(locale), code),
    // El id del código distingue eventos con el mismo número en otro entorno.
    idempotencyKey: `outbox-${String(id)}-${codeId}`,
  };
}

/** Envía un evento y lo cierra, con la fila bloqueada. Si el correo falla, queda pendiente. */
export function dispatchEvent(
  { outbox, codes, mailer }: DispatchDependencies,
  { id, nonce }: DispatchRequest,
  trace: RequestTrace,
): Promise<DispatchResult> {
  return outbox.run(async (events) => {
    const stored = await events.readNonce(id);
    if (stored === undefined || !(await isSameNonce(stored, nonce))) return 'ignored';
    const pending = await events.take(id, nonce);
    if (!pending) return 'ignored';
    const kind = CODE_KINDS.get(pending.event);
    if (!kind) {
      trace.fail('dispatch', { name: 'UnknownEvent', code: pending.event });
      return 'unknown_event';
    }

    // Un reintento tardío no envía un código muerto después del nuevo.
    const mail = (await events.isReplaced(id))
      ? 'code_replaced'
      : await prepareMail(id, kind, pending.payload, codes, trace);
    if (typeof mail === 'string') {
      await events.close(id, mail);
      return mail;
    }
    await trace.external(() => mailer.send(mail));
    await events.close(id, null);
    return 'sent';
  });
}
