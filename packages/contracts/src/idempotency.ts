import { z } from 'zod';

/** Encabezado `Idempotency-Key`: un UUID v4 por envío. */
export const idempotencyKeySchema = z.uuidv4().toLowerCase();
