import { type ApiError, apiErrorSchema } from '@katinails/contracts';

const REGION = 'sa-east-1';
const TIMEOUT_MS = 30_000;

export type CommandFailure =
  | { kind: 'rejected'; error: ApiError }
  /** No hubo respuesta: el comando pudo hacerse o no. */
  | { kind: 'unreachable' }
  /** Respondió algo que no es de la API, por ejemplo la página de error de la red. */
  | { kind: 'unreadable' };

export type CommandOutcome<T> =
  /** `requestId` identifica la solicitud en los registros de la API. */
  { kind: 'done'; response: T; requestId: string | null } | CommandFailure;

export interface Command<T> {
  method?: 'POST' | 'PUT';
  path: string;
  body: string;
  /** Llave de idempotencia. */
  key: string;
  accessToken?: string;
  /** Esquema de la respuesta, de `@katinails/contracts`. */
  schema: { safeParse: (json: unknown) => { success: true; data: T } | { success: false } };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/** Envía un comando a la API. Nunca lanza: toda falla es un resultado. */
export async function sendCommand<T>(command: Command<T>): Promise<CommandOutcome<T>> {
  const { method = 'POST', path, body, key, accessToken, schema } = command;
  let response: Response;
  try {
    response = await fetch(`${import.meta.env.VITE_API_URL}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'idempotency-key': key,
        'x-region': REGION,
        ...(accessToken === undefined ? {} : { authorization: `Bearer ${accessToken}` }),
      },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { kind: 'unreachable' };
  }

  const json = await readJson(response);
  if (response.ok) {
    const parsed = schema.safeParse(json);
    if (!parsed.success) return { kind: 'unreadable' };
    const requestId = response.headers.get('x-request-id');
    return { kind: 'done', response: parsed.data, requestId };
  }
  const error = apiErrorSchema.safeParse(json);
  return error.success ? { kind: 'rejected', error: error.data } : { kind: 'unreadable' };
}

/** La API rechazó el comando y no lo va a terminar: el próximo envío empieza de cero. */
export function isFinalRejection(outcome: { kind: string; error?: ApiError }): boolean {
  if (outcome.kind !== 'rejected' || !outcome.error) return false;
  // Con la sesión rechazada, la API no llegó a mirar la llave: el envío anterior pudo hacerse.
  return !['internal_error', 'request_in_progress', 'session_expired', 'unauthorized'].includes(
    outcome.error.error,
  );
}

/** El servidor ya no acepta la sesión: hay que entrar de nuevo. */
export const isSessionOver = ({ error }: { kind: string; error?: ApiError }): boolean =>
  error?.error === 'session_expired' || error?.error === 'unauthorized';
