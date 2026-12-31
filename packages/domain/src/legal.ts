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

/** Regla para reservar o comprar. Cuál versión es la vigente lo decide la base: aquí no se comparan. */
export function assertLegalAccepted(versions: {
  current: readonly LegalVersion[];
  accepted: readonly LegalVersion[];
}): void {
  const isAccepted = ({ document, version }: LegalVersion) =>
    versions.accepted.some((item) => item.document === document && item.version === version);

  const missing = versions.current.filter((item) => !isAccepted(item));
  if (missing.length > 0) {
    throw new LegalAcceptanceRequiredError(missing.map((item) => item.document));
  }
}
