import { idempotencyKeySchema, parseRegistration, type Registration } from '@katinails/contracts';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  createRegistration,
  REGISTRATION_COMMAND,
  type RegistrationDependencies,
} from '../application/create-registration.ts';
import { ApiError } from '../errors.ts';
import { clientIp } from './client-ip.ts';
import { parseDevice } from './device.ts';
import type { ApiEnv } from './env.ts';

const BODY_MAX_BYTES = 16 * 1024;
/** Origen de la app Android: el que Capacitor usa por defecto. */
const ANDROID_ORIGIN = 'https://localhost';
/** Sin una IP válida, todas las solicitudes comparten un mismo contador. */
const SHARED_IP = 'unknown';

export interface RegistrationRouteDependencies extends RegistrationDependencies {
  /** Acepta `x-forwarded-for`: solo en local. */
  trustForwardedFor: boolean;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function parseRequest(c: Context<ApiEnv>, body: string): { form: Registration; key: string } {
  const form = parseRegistration(parseJson(body));
  const key = idempotencyKeySchema.safeParse(c.req.header('idempotency-key'));
  if (form.ok && key.success) return { form: form.data, key: key.data };

  if (key.success && !form.ok && form.code === 'captcha_failed') throw new ApiError(form.code);
  const formFields = !form.ok && form.code === 'validation_failed' ? form.fields : [];
  const fields = key.success ? formFields : [...formFields, 'idempotencyKey'];
  throw new ApiError('validation_failed', fields.length === 0 ? {} : { fields });
}

export function registrationRoutes(dependencies: RegistrationRouteDependencies) {
  return new Hono<ApiEnv>().post(
    '/registrations',
    async (c, next) => {
      c.get('trace').command = REGISTRATION_COMMAND;
      await next();
    },
    bodyLimit({
      maxSize: BODY_MAX_BYTES,
      onError: () => {
        throw new ApiError('payload_too_large');
      },
    }),
    async (c) => {
      const body = await c.req.text();
      const trace = c.get('trace');
      const parsed = parseRequest(c, body);
      const ip = clientIp((name) => c.req.header(name), dependencies.trustForwardedFor);
      if (ip === undefined) trace.fail('client_ip', { name: 'InvalidClientIp' });
      const request = {
        ...parsed,
        body,
        ip: ip ?? SHARED_IP,
        device: parseDevice(c.req.header('user-agent')),
        channel: c.req.header('origin') === ANDROID_ORIGIN ? 'android' : 'web',
      } as const;
      const response = await createRegistration(dependencies, request, trace);
      return new Response(response.body, {
        status: response.status,
        // La respuesta lleva una sesión: ninguna caché la guarda.
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    },
  );
}
