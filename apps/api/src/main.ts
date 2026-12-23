import { createUnitOfWork } from './adapters/postgres/unit-of-work.ts';
import { createErrorReporter } from './adapters/sentry/error-reporter.ts';
import { createAuthGateway } from './adapters/supabase-auth/auth-gateway.ts';
import { createSessionVerifier } from './adapters/supabase-auth/session-verifier.ts';
import { createCaptchaVerifier } from './adapters/turnstile/captcha-verifier.ts';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createSecrets } from './secrets.ts';

/** Lo que da el lugar donde corre la API: aquí no se usa ninguna función propia de Deno. */
interface Runtime {
  env: Readonly<Record<string, string | undefined>>;
  runInBackground: (task: Promise<void>) => void;
}

/** Arma la API con sus adaptadores reales. */
export function createApi({ env, runInBackground }: Runtime) {
  const config = loadConfig(env);
  const { supabaseUrl, supabaseSecretKey, isLocal } = config;
  return createApp({
    unitOfWork: createUnitOfWork(config),
    auth: createAuthGateway({ supabaseUrl, secretKey: supabaseSecretKey }),
    sessions: createSessionVerifier({ supabaseUrl, issuer: config.jwtIssuer }),
    captcha: createCaptchaVerifier({ secretKey: config.turnstileSecretKey }),
    secrets: createSecrets(supabaseSecretKey),
    reporter: createErrorReporter({
      dsn: config.sentryDsn,
      environment: isLocal ? 'local' : new URL(supabaseUrl).hostname,
    }),
    allowedOrigins: config.allowedOrigins,
    trustForwardedFor: isLocal,
    writeLog: (line) => {
      console.log(line);
    },
    runInBackground,
  });
}
