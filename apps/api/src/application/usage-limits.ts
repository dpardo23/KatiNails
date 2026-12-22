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

/** Consume un intento del límite o rechaza la solicitud. */
export async function consumeOrReject(
  { rateLimiter }: Pick<Repositories, 'rateLimiter'>,
  bucket: string,
  limit: UsageLimit,
): Promise<void> {
  const retryAfter = await rateLimiter.consume(bucket, limit);
  if (retryAfter > 0) throw new ApiError('rate_limited', { retryAfter });
}
