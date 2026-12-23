import type { ApiError as ApiErrorBody } from '@katinails/contracts';
import { type Context, Hono } from 'hono';
import { ApiError } from './errors.ts';
import type { ApiEnv } from './http/env.ts';
import { corsFor, requireAllowedOrigin } from './http/origin.ts';
import { type RegistrationRouteDependencies, registrationRoutes } from './http/registrations.ts';
import { type LogDependencies, requestLog } from './http/request-log.ts';
import { requireSession } from './http/session.ts';
import type { SessionVerifier } from './ports/services.ts';
import { requestId } from './request-id.ts';
import { RequestTrace } from './request-trace.ts';

export interface AppDependencies extends RegistrationRouteDependencies, LogDependencies {
  allowedOrigins: readonly string[];
  sessions: SessionVerifier;
}

function respondError(c: Context<ApiEnv>, error: ApiError) {
  const { code, details, status } = error;
  c.get('trace').code = code;
  const body: ApiErrorBody = { error: code, request_id: c.get('requestId'), ...details };
  return c.json(body, status);
}

/** App de la API. La función de Supabase la monta bajo /api (supabase/functions/api/index.ts). */
export function createApp(dependencies: AppDependencies) {
  const { allowedOrigins } = dependencies;
  const app = new Hono<ApiEnv>().basePath('/api');

  app.use(requestId());
  app.use(async (c, next) => {
    c.set('trace', new RequestTrace(c.get('requestId')));
    await next();
  });
  app.use(requestLog(dependencies), requireAllowedOrigin(allowedOrigins), corsFor(allowedOrigins));
  // Antes de toda ruta: una nueva queda cubierta sin hacer nada.
  app.use(requireSession(dependencies.sessions));

  app.notFound((c) => respondError(c, new ApiError('not_found')));
  app.onError((error, c) => {
    if (error instanceof ApiError) return respondError(c, error);
    c.get('trace').fail('request', error);
    return respondError(c, new ApiError('internal_error'));
  });

  app.get('/health', (c) => {
    c.get('trace').command = 'health';
    return c.json({ status: 'ok' });
  });
  app.route('/', registrationRoutes(dependencies));
  return app;
}
