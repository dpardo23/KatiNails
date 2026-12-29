import { emailVerificationRequested, type Locale, passwordResetRequested } from '@katinails/domain';
import type { EmailCodeKind, EmailCodes } from '../email-codes.ts';
import type { Repositories } from '../ports/repositories.ts';

/** Evento que pide enviar cada código. */
const EVENTS = {
  email_verification: emailVerificationRequested,
  password_reset: passwordResetRequested,
} satisfies Record<EmailCodeKind, unknown>;

interface CodeRecipient {
  accountId: string;
  email: string;
  locale: Locale;
}

/** Reemplaza el código de la cuenta y pide su envío, en la transacción del comando (ADR-0074). */
export async function issueCode(
  { emailCodes, outbox }: Pick<Repositories, 'emailCodes' | 'outbox'>,
  codes: EmailCodes,
  kind: EmailCodeKind,
  { accountId, email, locale }: CodeRecipient,
): Promise<void> {
  const codeId = crypto.randomUUID();
  const code = codes.generate();
  const hash = await codes.hash(kind, codeId, accountId, code);
  const expiresAt = await emailCodes.save(accountId, kind, { id: codeId, hash });
  const sealedCode = await codes.seal(kind, codeId, email, code);
  await outbox.publish([
    EVENTS[kind]({
      accountId,
      email,
      locale,
      codeId,
      sealedCode,
      expiresAt: expiresAt.toISOString(),
    }),
  ]);
}
