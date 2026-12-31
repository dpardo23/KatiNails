import { z } from 'zod/mini';

/** Encabezado `Idempotency-Key`: un UUID v4 por envío. */
export const idempotencyKeySchema = z.uuidv4().check(z.toLowerCase());
