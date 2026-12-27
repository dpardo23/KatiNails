import type { Mailer } from '../../ports/mailer.ts';
import { postMail } from './post-mail.ts';

/** Buzón de Supabase local (Mailpit), visto desde el contenedor de las funciones. */
export function createLocalMailer({
  fetch: request = fetch,
}: { fetch?: typeof fetch } = {}): Mailer {
  return {
    send: ({ to, subject, text }) =>
      postMail(
        request,
        'http://inbucket:8025/api/v1/send',
        {},
        {
          From: { Email: 'katinails@example.com', Name: 'Katinails' },
          To: [{ Email: to }],
          Subject: subject,
          Text: text,
        },
      ),
  };
}
