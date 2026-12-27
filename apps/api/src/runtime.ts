import { createErrorReporter } from './adapters/sentry/error-reporter.ts';
import type { LogDependencies } from './http/request-log.ts';

/** Lo que da el lugar donde corre una función: aquí no se usa ninguna función propia de Deno. */
export interface Runtime {
  env: Readonly<Record<string, string | undefined>>;
  runInBackground: (task: Promise<void>) => void;
}

interface Options {
  sentryDsn: string | undefined;
  supabaseUrl: string;
  isLocal: boolean;
}

/** Registro en la consola y fallas a Sentry. */
export function logDependencies(
  { sentryDsn, supabaseUrl, isLocal }: Options,
  runInBackground: Runtime['runInBackground'],
): LogDependencies {
  return {
    writeLog: (line) => {
      console.log(line);
    },
    reporter: createErrorReporter({
      dsn: sentryDsn,
      environment: isLocal ? 'local' : new URL(supabaseUrl).hostname,
    }),
    runInBackground,
  };
}
