import type { ApiErrorCode } from '@katinails/contracts';
import {
  RESEND_WAIT_SECONDS,
  VERIFICATION_CODES_PER_DAY,
  VERIFICATION_CODES_PER_HOUR,
} from '@katinails/domain';
import { ApiError } from '../errors.ts';
import type { Repositories, UsageLimit } from '../ports/repositories.ts';

const HOUR_SECONDS = 3600;
const DAY_SECONDS = 24 * HOUR_SECONDS;

/** Límites de los comandos sin sesión. */
export const PUBLIC_COMMAND_LIMITS = {
  /** Antes del captcha: amplio, para que las fichas falsas no agoten el cupo de una red compartida. */
  ipAttempts: { maxHits: 30, windowSeconds: HOUR_SECONDS },
  /** Después de un captcha válido. */
  ip: { maxHits: 5, windowSeconds: HOUR_SECONDS },
  email: { maxHits: 3, windowSeconds: HOUR_SECONDS },
} as const;

/** Límite general de una sesión, sumando todos sus comandos. */
export const SESSION_LIMITS = {
  user: { maxHits: 60, windowSeconds: 60 },
  /** También el tope de iniciar sesión, con su propio contador. */
  ip: { maxHits: 120, windowSeconds: 60 },
} as const;

/** Códigos nuevos por cuenta. */
export const NEW_CODES_LIMITS = {
  day: { maxHits: VERIFICATION_CODES_PER_DAY, windowSeconds: DAY_SECONDS },
  hour: { maxHits: VERIFICATION_CODES_PER_HOUR, windowSeconds: HOUR_SECONDS },
};

/** Códigos para recuperar la contraseña, exista o no la cuenta. */
export const RESET_CODES_LIMITS = {
  /** Por correo. */
  wait: { maxHits: 1, windowSeconds: RESEND_WAIT_SECONDS },
  hour: NEW_CODES_LIMITS.hour,
  /** Por correo desde una misma conexión. */
  emailIpDay: { maxHits: 10, windowSeconds: DAY_SECONDS },
  /** Por correo, sumando todas las conexiones. */
  emailDay: { maxHits: 30, windowSeconds: DAY_SECONDS },
  /** Por conexión, sumando todos los correos. */
  ipDay: { maxHits: 20, windowSeconds: DAY_SECONDS },
};

/** Consume un intento del límite o rechaza la solicitud. */
export async function consumeOrReject(
  { rateLimiter }: Pick<Repositories, 'rateLimiter'>,
  bucket: string,
  limit: UsageLimit,
  code: Extract<ApiErrorCode, 'rate_limited' | 'resend_too_soon'> = 'rate_limited',
): Promise<void> {
  const retryAfter = await rateLimiter.consume(bucket, limit);
  if (retryAfter > 0) throw new ApiError(code, { retryAfter });
}
