// cspell:ignore mailpit
import { retryLostMail } from './database.ts';

// Buzón de Supabase local (Mailpit). Solo se lee: otras pruebas lo usan a la vez.
const MAILBOX_URL = 'http://127.0.0.1:56324/api/v1';
const LIMIT_MS = 25_000;
const WAIT_MS = 250;
// Un correo normal tarda menos: recién entonces se mira si se perdió.
const RETRY_MS = 5_000;

interface Mail {
  id: string;
  subject: string;
  code: string;
}

interface Summary {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

async function read<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${MAILBOX_URL}${path}`);
  } catch (error) {
    throw new Error(`El buzón local no responde en ${MAILBOX_URL}.`, { cause: error });
  }
  if (!res.ok) throw new Error(`El buzón local respondió ${String(res.status)} en ${path}.`);
  return (await res.json()) as T;
}

/**
 * Espera el correo con el código que llegó a esa dirección, distinto de `previous` y con ese asunto,
 * si se indican.
 */
export async function readMail(email: string, previous?: Mail, subject?: string): Promise<Mail> {
  const search = `/search?query=${encodeURIComponent(`to:"${email}"`)}`;
  const deadline = Date.now() + LIMIT_MS;
  let retryAt = Date.now() + RETRY_MS;
  do {
    const { messages } = await read<{ messages: Summary[] }>(search);
    // La búsqueda acepta coincidencias parciales: la dirección se compara completa.
    const found = messages.find(
      ({ ID, Subject, To }) =>
        ID !== previous?.id &&
        (subject === undefined || Subject === subject) &&
        To.some(({ Address }) => Address === email),
    );
    if (found) {
      const { Text } = await read<{ Text: string }>(`/message/${found.ID}`);
      const code = /(?<!\d)\d{6}(?!\d)/.exec(Text)?.[0];
      if (code === undefined) throw new Error('El correo no trae un código de 6 dígitos.');
      return { id: found.ID, subject: found.Subject, code };
    }
    if (Date.now() >= retryAt) {
      await retryLostMail(email);
      retryAt = Date.now() + RETRY_MS;
    }
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  } while (Date.now() < deadline);
  throw new Error(`No llegó ningún correo nuevo a ${email} en ${String(LIMIT_MS / 1000)} s.`);
}
