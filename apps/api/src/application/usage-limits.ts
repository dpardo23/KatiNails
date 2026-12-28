import { VERIFICATION_CODES_PER_DAY, VERIFICATION_CODES_PER_HOUR } from '@katinails/domain';
import { ApiError } from '../errors.ts';
import type { Repositories, UsageLimit } from '../ports/repositories.ts';

const HOUR_SECONDS = 3600;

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
  day: { maxHits: VERIFICATION_CODES_PER_DAY, windowSeconds: 24 * HOUR_SECONDS },
  hour: { maxHits: VERIFICATION_CODES_PER_HOUR, windowSeconds: HOUR_SECONDS },
};

/** Consume un intento del límite o rechaza la solicitud. */
export async function consumeOrReject(
  { rateLimiter }: Pick<Repositories, 'rateLimiter'>,
  bucket: string,
  limit: UsageLimit,
): Promise<void> {
  const retryAfter = await rateLimiter.consume(bucket, limit);
  if (retryAfter > 0) throw new ApiError('rate_limited', { retryAfter });
}
