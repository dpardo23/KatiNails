import { emailVerificationRequested, type Locale } from '@katinails/domain';
import type { EmailCodes } from '../email-codes.ts';
import type { Repositories } from '../ports/repositories.ts';

interface CodeRecipient {
  accountId: string;
  email: string;
  locale: Locale;
}

/** Reemplaza el código de la cuenta y pide su envío, en la transacción del comando (ADR-0074). */
export async function issueCode(
  { emailCodes, outbox }: Pick<Repositories, 'emailCodes' | 'outbox'>,
  codes: EmailCodes,
  { accountId, email, locale }: CodeRecipient,
): Promise<void> {
  const codeId = crypto.randomUUID();
  const code = codes.generate();
  const hash = await codes.hash('email_verification', codeId, code);
  const expiresAt = await emailCodes.save(accountId, { id: codeId, hash });
  const sealedCode = await codes.seal('email_verification', codeId, email, code);
  await outbox.publish([
    emailVerificationRequested({
      accountId,
      email,
      locale,
      codeId,
      sealedCode,
      expiresAt: expiresAt.toISOString(),
    }),
  ]);
}
