import { LEGAL_DOCUMENTS } from '@katinails/domain';
import { z } from 'zod';
import { parseWith } from './parse.ts';

const VERSION_MAX_LENGTH = 20;

const acceptedDocumentSchema = z.strictObject({
  document: z.enum(LEGAL_DOCUMENTS),
  version: z
    .string()
    .max(VERSION_MAX_LENGTH)
    .regex(/^\d+\.\d+\.\d+$/),
});

/** Cuerpo de `POST /legal-acceptances`, y también su respuesta. */
export const legalAcceptancesSchema = z.strictObject({
  documents: z
    .array(acceptedDocumentSchema)
    .min(1)
    .max(LEGAL_DOCUMENTS.length)
    .refine((items) => new Set(items.map(({ document }) => document)).size === items.length),
});
export type LegalAcceptances = z.infer<typeof legalAcceptancesSchema>;

export const parseLegalAcceptances = (input: unknown) => parseWith(legalAcceptancesSchema, input);
