import { LEGAL_DOCUMENTS } from '@katinails/domain';
import { z } from 'zod/mini';
import { parseWith } from './parse.ts';

const VERSION_MAX_LENGTH = 20;

const acceptedDocumentSchema = z.strictObject({
  document: z.enum(LEGAL_DOCUMENTS),
  version: z.string().check(z.maxLength(VERSION_MAX_LENGTH), z.regex(/^\d+\.\d+\.\d+$/)),
});

/** Cuerpo de `POST /legal-acceptances`, y también su respuesta. */
export const legalAcceptancesSchema = z.strictObject({
  documents: z.array(acceptedDocumentSchema).check(
    z.minLength(1),
    z.maxLength(LEGAL_DOCUMENTS.length),
    z.refine((items) => new Set(items.map(({ document }) => document)).size === items.length),
  ),
});
export type LegalAcceptances = z.infer<typeof legalAcceptancesSchema>;

export const parseLegalAcceptances = (input: unknown) => parseWith(legalAcceptancesSchema, input);
