import {
  type ApiError as ApiErrorBody,
  idempotencyKeySchema,
  type Parsed,
} from '@katinails/contracts';
import type { Context, MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { CommandResponse } from '../application/idempotency.ts';
import { ApiError } from '../errors.ts';
import { clientIp } from './client-ip.ts';
import { parseDevice } from './device.ts';
import type { ApiEnv } from './env.ts';
import { parseJson } from './json.ts';

const BODY_MAX_BYTES = 16 * 1024;
/** Sin una IP válida, todas las solicitudes comparten un mismo contador. */
const SHARED_IP = 'unknown';

const limitBody = bodyLimit({
  maxSize: BODY_MAX_BYTES,
  onError: () => {
    throw new ApiError('payload_too_large');
  },
});

/** Va antes de cada comando: su nombre en el registro y el tamaño máximo del cuerpo. */
export function command(name: string): MiddlewareHandler<ApiEnv> {
  return (c, next) => {
    c.get('trace').command = name;
    return limitBody(c, next);
  };
}

type Parse<T> = (input: unknown) => Parsed<T> | { ok: false; code: 'captcha_failed' };

/** Valida el cuerpo y la llave de idempotencia, y reúne lo que todo comando necesita. */
export async function readCommand<T>(
  c: Context<ApiEnv>,
  parse: Parse<T>,
  trustForwardedFor: boolean,
) {
  const body = await c.req.text();
  const parsed = parse(parseJson(body));
  const key = idempotencyKeySchema.safeParse(c.req.header('idempotency-key'));
  if (!parsed.ok || !key.success) {
    if (key.success && !parsed.ok && parsed.code === 'captcha_failed') {
      throw new ApiError(parsed.code);
    }
    const bodyFields = !parsed.ok && parsed.code === 'validation_failed' ? parsed.fields : [];
    const fields = key.success ? bodyFields : [...bodyFields, 'idempotencyKey'];
    throw new ApiError('validation_failed', fields.length === 0 ? {} : { fields });
  }

  const ip = clientIp((name) => c.req.header(name), trustForwardedFor);
  if (ip === undefined) c.get('trace').fail('client_ip', { name: 'InvalidClientIp' });
  return {
    data: parsed.data,
    key: key.data,
    body,
    ip: ip ?? SHARED_IP,
    device: parseDevice(c.req.header('user-agent')),
  };
}

/** Entrega la respuesta de un comando tal como quedó guardada. */
export function respondCommand(c: Context<ApiEnv>, { status, body }: CommandResponse): Response {
  if (status >= 400) c.get('trace').code = (JSON.parse(body) as ApiErrorBody).error;
  return new Response(body, {
    status,
    // Puede llevar una sesión o datos de la persona: ninguna caché la guarda.
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
