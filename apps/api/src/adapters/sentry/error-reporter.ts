import type { ErrorReporter, RequestLog } from '../../ports/services.ts';

const TIMEOUT_MS = 5_000;

interface Options {
  dsn: string | undefined;
  environment: string;
  fetch?: typeof fetch;
}

/** Evento de Sentry con lo mismo que la línea de registro. */
function toEvent(log: RequestLog, environment: string) {
  const { request_id, command, status, code, failures = [] } = log;
  const [first] = failures;
  const cause = [first?.stage, first?.name, first?.code].filter(Boolean).join(' ');
  return {
    event_id: crypto.randomUUID().replaceAll('-', ''),
    timestamp: new Date().toISOString(),
    platform: 'javascript',
    level: 'error',
    environment,
    message: `${command}: ${cause}`,
    fingerprint: [command, cause],
    tags: { request_id, command, code, status: String(status) },
    extra: { ...log },
  };
}

/** Envía las fallas a Sentry sin SDK: el del runtime no está soportado. Sin DSN no hace nada. */
export function createErrorReporter({
  dsn,
  environment,
  fetch: request = fetch,
}: Options): ErrorReporter {
  if (!dsn) return { report: () => Promise.resolve() };
  const { protocol, host, username, pathname } = new URL(dsn);
  const url = `${protocol}//${host}/api${pathname}/envelope/`;

  return {
    async report(log) {
      const event = toEvent(log, environment);
      const lines = [{ event_id: event.event_id }, { type: 'event' }, event];
      try {
        await request(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-sentry-envelope',
            'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=katinails-api/1, sentry_key=${username}`,
          },
          body: lines.map((line) => JSON.stringify(line)).join('\n'),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        // La falla ya quedó en el registro de la solicitud.
      }
    },
  };
}
