import { ServiceError } from '../../errors.ts';

const TIMEOUT_MS = 5_000;

/** Envía un correo a un servicio HTTP. El error solo lleva el estado: nunca la respuesta. */
export async function postMail(
  request: typeof fetch,
  url: string,
  headers: Record<string, string>,
  body: object,
): Promise<void> {
  let response: Response;
  try {
    response = await request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ServiceError('mail', 'unreachable');
  }
  // La respuesta no se usa: se suelta para liberar la conexión.
  await response.body?.cancel().catch(() => undefined);
  if (!response.ok) throw new ServiceError('mail', String(response.status));
}
