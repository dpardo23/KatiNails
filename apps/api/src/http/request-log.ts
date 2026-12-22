import type { MiddlewareHandler } from 'hono';
import type { ErrorReporter, RequestLog } from '../ports/services.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { ApiEnv } from './env.ts';

export interface LogDependencies {
  /** Escribe una línea en el registro. */
  writeLog: (line: string) => void;
  reporter: ErrorReporter;
  /** Deja una tarea corriendo sin retrasar la respuesta. */
  runInBackground: (task: Promise<void>) => void;
}

function toLog(trace: RequestTrace, status: number, durationMs: number): RequestLog {
  return {
    request_id: trace.requestId,
    command: trace.command,
    status,
    code: trace.code,
    duration_ms: Math.round(durationMs),
    external_ms: Math.round(trace.externalMs),
    ...(trace.failures.length === 0 ? {} : { failures: trace.failures }),
  };
}

/** Escribe una línea JSON por solicitud. Las fallas internas van además al panel de errores. */
export function requestLog(dependencies: LogDependencies): MiddlewareHandler<ApiEnv> {
  const { writeLog, reporter, runInBackground } = dependencies;
  return async (c, next) => {
    const start = performance.now();
    await next();
    const log = toLog(c.get('trace'), c.res.status, performance.now() - start);
    writeLog(JSON.stringify(log));
    if (log.failures) runInBackground(reporter.report(log));
  };
}
