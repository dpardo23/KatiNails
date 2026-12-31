import { LOCALES } from '@katinails/domain';
import { z } from 'zod/mini';
import { parseWith } from './parse.ts';

/** Cuerpo de `PUT /account/locale`, y también su respuesta. */
export const accountLocaleSchema = z.strictObject({ locale: z.enum(LOCALES) });
export type AccountLocale = z.infer<typeof accountLocaleSchema>;

export const parseAccountLocale = (input: unknown) => parseWith(accountLocaleSchema, input);
