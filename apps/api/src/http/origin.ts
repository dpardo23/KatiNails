import type { MiddlewareHandler } from 'hono';
import { cors } from 'hono/cors';
import { ApiError } from '../errors.ts';
import type { ApiEnv } from './env.ts';

const PREFLIGHT_SECONDS = 600;

/** Rechaza un navegador que llama desde otro sitio. Sin `Origin` no es un navegador: pasa. */
export function requireAllowedOrigin(allowed: readonly string[]): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    const origin = c.req.header('origin');
    if (origin !== undefined && !allowed.includes(origin)) throw new ApiError('origin_not_allowed');
    await next();
  };
}

export function corsFor(allowed: readonly string[]) {
  return cors({
    origin: (origin) => (allowed.includes(origin) ? origin : null),
    allowMethods: ['GET', 'POST', 'PUT'],
    allowHeaders: ['authorization', 'content-type', 'idempotency-key', 'x-region'],
    exposeHeaders: ['x-request-id'],
    maxAge: PREFLIGHT_SECONDS,
  });
}
