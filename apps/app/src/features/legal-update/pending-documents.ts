import { LEGAL_DOCUMENTS, type Locale, LOCALES } from '@katinails/domain';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod/mini';

const pendingDocumentsSchema = z.array(
  z.object({
    document: z.enum(LEGAL_DOCUMENTS),
    version: z.string(),
    effective_at: z.iso.datetime({ offset: true }),
    summary: z.record(z.enum(LOCALES), z.array(z.string())),
  }),
);
export type PendingDocument = z.infer<typeof pendingDocumentsSchema>[number];

/** Comprueba lo leído y lo ordena siempre igual. */
export const parsePendingDocuments = (rows: unknown): PendingDocument[] =>
  pendingDocumentsSchema
    .parse(rows)
    .sort((a, b) => LEGAL_DOCUMENTS.indexOf(a.document) - LEGAL_DOCUMENTS.indexOf(b.document));

export const pendingDocumentsQuery = queryOptions({
  queryKey: ['pending-legal-documents'],
  // Volver de la pestaña del documento no cambia el texto bajo una casilla ya marcada: si salió otra
  // versión, lo dice la API al aceptar.
  staleTime: Infinity,
  // Cada visita lee de nuevo: una lista vacía guardada cerraría la pantalla sin mirar.
  gcTime: 0,
  // El cliente de Supabase ya reintenta los cortes de red.
  retry: false,
  queryFn: async () => {
    const { readPendingLegalDocuments } = await import('../../lib/session.ts');
    return parsePendingDocuments(await readPendingLegalDocuments());
  },
});

/** Día de Bolivia en que empezó a regir. */
export const formatEffectiveDate = (instant: string, locale: Locale): string =>
  new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'America/La_Paz',
  }).format(new Date(instant));
