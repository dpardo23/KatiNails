import type { LegalAcceptances } from '@katinails/contracts';
import type { LegalVersion } from '@katinails/domain';
import { ApiError } from '../errors.ts';
import type { Device, UnitOfWork } from '../ports/repositories.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { Secrets } from '../secrets.ts';
import { type ClientRequest, runClientCommand } from './client-command.ts';
import type { CommandResponse } from './idempotency.ts';

export const ACCEPT_LEGAL_COMMAND = 'accept_legal';

export interface LegalAcceptanceDependencies {
  unitOfWork: UnitOfWork;
  secrets: Secrets;
}

/** Registra que la clienta de la sesión aceptó la versión vigente de esos documentos. */
export function acceptLegal(
  dependencies: LegalAcceptanceDependencies,
  request: ClientRequest & LegalAcceptances & { device: Device },
  trace: RequestTrace,
): Promise<CommandResponse> {
  const { accountId, documents, device } = request;
  return runClientCommand(
    dependencies,
    ACCEPT_LEGAL_COMMAND,
    request,
    trace,
    async ({ accounts }) => {
      const status = await accounts.findLegalStatus(accountId);
      // Se lanza, no se devuelve: al completar la cuenta, la misma llave sirve.
      if (!status) throw new ApiError('forbidden');

      const { current, locale, ageDeclaration } = status;
      const isCurrent = ({ document, version }: LegalVersion) =>
        current.some((item) => item.document === document && item.version === version);
      // Todas antes de guardar: un rechazo devuelto conserva lo que ya se guardó.
      if (!documents.every(isCurrent)) return new ApiError('legal_version_outdated');

      await accounts.acceptLegal({ accountId, documents, locale, ageDeclaration, device });
      const response: LegalAcceptances = { documents };
      return { status: 200, body: JSON.stringify(response) };
    },
  );
}
