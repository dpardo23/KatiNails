import { createBaseApp } from './http/base-app.ts';
import { corsFor, requireAllowedOrigin } from './http/origin.ts';
import { type RegistrationRouteDependencies, registrationRoutes } from './http/registrations.ts';
import type { LogDependencies } from './http/request-log.ts';
import { requireSession } from './http/session.ts';
import type { SessionVerifier } from './ports/services.ts';

export interface AppDependencies extends RegistrationRouteDependencies, LogDependencies {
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
  return app;
}
