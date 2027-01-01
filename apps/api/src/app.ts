import { type AccountLocaleRouteDependencies, accountLocaleRoutes } from './http/account-locale.ts';
import { createBaseApp } from './http/base-app.ts';
import {
  type EmailVerificationRouteDependencies,
  emailVerificationRoutes,
} from './http/email-verifications.ts';
import {
  type GoogleRegistrationRouteDependencies,
  googleRegistrationRoutes,
} from './http/google-registrations.ts';
import {
  type LegalAcceptanceRouteDependencies,
  legalAcceptanceRoutes,
} from './http/legal-acceptances.ts';
import { corsFor, requireAllowedOrigin } from './http/origin.ts';
import {
  type PasswordResetRouteDependencies,
  passwordResetRoutes,
} from './http/password-resets.ts';
import { type RegistrationRouteDependencies, registrationRoutes } from './http/registrations.ts';
import type { LogDependencies } from './http/request-log.ts';
import { requireSession } from './http/session.ts';
import { type SessionRouteDependencies, sessionRoutes } from './http/sessions.ts';
import type { SessionVerifier } from './ports/services.ts';

export interface AppDependencies
  extends
    RegistrationRouteDependencies,
    SessionRouteDependencies,
    PasswordResetRouteDependencies,
    EmailVerificationRouteDependencies,
    AccountLocaleRouteDependencies,
    LegalAcceptanceRouteDependencies,
    GoogleRegistrationRouteDependencies,
    LogDependencies {
  allowedOrigins: readonly string[];
  sessions: SessionVerifier;
}

/** App de la API. La función de Supabase la monta bajo /api (supabase/functions/api/index.ts). */
export function createApp(dependencies: AppDependencies) {
  const { allowedOrigins } = dependencies;
  const app = createBaseApp('/api', dependencies);

  app.use(requireAllowedOrigin(allowedOrigins), corsFor(allowedOrigins));
  // Antes de toda ruta: una nueva queda cubierta sin hacer nada.
  app.use(requireSession(dependencies.sessions));

  app.get('/health', (c) => {
    c.get('trace').command = 'health';
    return c.json({ status: 'ok' });
  });
  app.route('/', registrationRoutes(dependencies));
  app.route('/', sessionRoutes(dependencies));
  app.route('/', passwordResetRoutes(dependencies));
  app.route('/', emailVerificationRoutes(dependencies));
  app.route('/', accountLocaleRoutes(dependencies));
  app.route('/', legalAcceptanceRoutes(dependencies));
  app.route('/', googleRegistrationRoutes(dependencies));
  return app;
}
