import { DomainError } from './domain-error.ts';

export const LEGAL_DOCUMENTS = ['terms', 'privacy'] as const;
export type LegalDocument = (typeof LEGAL_DOCUMENTS)[number];

export interface LegalVersion {
  document: LegalDocument;
  version: string;
}

/** Lleva los documentos que falta aceptar, para mostrarlos. */
export class LegalAcceptanceRequiredError extends DomainError {
  readonly documents: readonly LegalDocument[];

  constructor(documents: readonly LegalDocument[]) {
    super('legal_acceptance_required');
    this.documents = documents;
  }
}

/**
 * Regla para reservar o comprar. Cuál versión es la vigente lo decide la base: aquí no se comparan.
 * Un documento nunca aceptado falta siempre, aunque la lista de vigentes llegue vacía o incompleta.
 */
export function assertLegalAccepted(versions: {
  current: readonly LegalVersion[];
  accepted: readonly LegalVersion[];
}): void {
  const isMissing = (document: LegalDocument) => {
    const accepted = versions.accepted.filter((item) => item.document === document);
    const current = versions.current.filter((item) => item.document === document);
    return (
      accepted.length === 0 ||
      current.some(({ version }) => !accepted.some((item) => item.version === version))
    );
  };

  const missing = LEGAL_DOCUMENTS.filter(isMissing);
  if (missing.length > 0) throw new LegalAcceptanceRequiredError(missing);
}
