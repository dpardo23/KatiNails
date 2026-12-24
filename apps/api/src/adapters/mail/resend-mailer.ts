import type { Mailer } from '../../ports/mailer.ts';
import { postMail } from './post-mail.ts';

interface Options {
  apiKey: string;
  /** Remitente: "Nombre <correo>". */
  from: string;
  fetch?: typeof fetch;
}

export function createResendMailer({ apiKey, from, fetch: request = fetch }: Options): Mailer {
  return {
    send: ({ to, subject, text, idempotencyKey }) =>
      postMail(
        request,
        'https://api.resend.com/emails',
        { Authorization: `Bearer ${apiKey}`, 'Idempotency-Key': idempotencyKey },
        { from, to: [to], subject, text },
      ),
  };
}
