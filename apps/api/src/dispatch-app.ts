import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  type DispatchDependencies,
  dispatchEvent,
  type DispatchRequest,
} from './application/dispatch-event.ts';
import { createBaseApp } from './http/base-app.ts';
import type { ApiEnv } from './http/env.ts';
import { parseJson } from './http/json.ts';
import type { LogDependencies } from './http/request-log.ts';

const BODY_MAX_BYTES = 1024;
/** 32 bytes en hexadecimal, como los escribe la base. */
const NONCE = /^[0-9a-f]{64}$/;

function parseRequest(text: string): DispatchRequest | undefined {
  const body = parseJson(text) as Record<string, unknown> | null;
  const id = body?.['outbox_id'];
  const nonce = body?.['dispatch_nonce'];
  if (typeof id !== 'number' || !Number.isSafeInteger(id)) return undefined;
  if (typeof nonce !== 'string' || !NONCE.test(nonce)) return undefined;
  return { id, nonce };
}

/** La única respuesta: quien llama no sabe si el evento existe ni qué pasó. Eso va al registro. */
const accepted = (c: Context<ApiEnv>) => c.json({}, 202);

/** App de `outbox-dispatch`: la llama la base por cada evento, sin sesión (ADR-0065). */
export function createDispatchApp(dependencies: DispatchDependencies & LogDependencies) {
  const app = createBaseApp('/outbox-dispatch', dependencies);

  app.post(
    '/',
    async (c, next) => {
      Object.assign(c.get('trace'), { command: 'outbox_dispatch', code: 'ignored' });
      await next();
    },
    bodyLimit({ maxSize: BODY_MAX_BYTES, onError: accepted }),
    async (c) => {
      const trace = c.get('trace');
      const request = parseRequest(await c.req.text());
      if (!request) return accepted(c);
      try {
        trace.code = await dispatchEvent(dependencies, request, trace);
      } catch (error) {
        // El evento sigue pendiente: lo reintenta el barrido.
        trace.code = 'internal_error';
        trace.fail('dispatch', error);
      }
      return accepted(c);
    },
  );
  return app;
}
