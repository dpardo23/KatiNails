import { createGoogleTokenVerifier } from './adapters/google/token-verifier.ts';
import { createUnitOfWork } from './adapters/postgres/unit-of-work.ts';
import { createAuthGateway } from './adapters/supabase-auth/auth-gateway.ts';
import { createSessionVerifier } from './adapters/supabase-auth/session-verifier.ts';
import { createCaptchaVerifier } from './adapters/turnstile/captcha-verifier.ts';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createEmailCodes } from './email-codes.ts';
import { logDependencies, type Runtime } from './runtime.ts';
import { createSecrets } from './secrets.ts';

/** Arma la API con sus adaptadores reales. */
export function createApi({ env, runInBackground }: Runtime) {
  const config = loadConfig(env);
  const { supabaseUrl, supabaseSecretKey, isLocal } = config;
  return createApp({
    unitOfWork: createUnitOfWork(config),
    auth: createAuthGateway({ supabaseUrl, secretKey: supabaseSecretKey }),
    sessions: createSessionVerifier({ supabaseUrl, issuer: config.jwtIssuer }),
    google: createGoogleTokenVerifier({
      clientId: config.googleClientId,
      certsUrl: config.googleCertsUrl,
    }),
    captcha: createCaptchaVerifier({ secretKey: config.turnstileSecretKey }),
    secrets: createSecrets(supabaseSecretKey),
    codes: createEmailCodes(supabaseSecretKey),
    allowedOrigins: config.allowedOrigins,
    trustForwardedFor: isLocal,
    ...logDependencies(config, runInBackground),
  });
}
