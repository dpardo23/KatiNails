import { type Context, Hono } from 'hono';
import { ApiError, errorBody } from '../errors.ts';
import { requestId } from '../request-id.ts';
import { RequestTrace } from '../request-trace.ts';
import type { ApiEnv } from './env.ts';
import { type LogDependencies, requestLog } from './request-log.ts';

function respondError(c: Context<ApiEnv>, error: ApiError) {
  c.get('trace').code = error.code;
  return c.json(errorBody(error, c.get('requestId')), error.status);
}

/** Lo que toda función lleva: identificador, registro por solicitud y errores sin detalles. */
export function createBaseApp(path: string, log: LogDependencies) {
  const app = new Hono<ApiEnv>().basePath(path);

  app.use(requestId());
  app.use(async (c, next) => {
    c.set('trace', new RequestTrace(c.get('requestId')));
    await next();
  });
  app.use(requestLog(log));

  app.notFound((c) => respondError(c, new ApiError('not_found')));
  app.onError((error, c) => {
    if (error instanceof ApiError) return respondError(c, error);
    c.get('trace').fail('request', error);
    return respondError(c, new ApiError('internal_error'));
  });
  return app;
}
