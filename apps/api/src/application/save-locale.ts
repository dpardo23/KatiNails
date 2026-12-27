import type { AccountLocale } from '@katinails/contracts';
import type { UnitOfWork } from '../ports/repositories.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { Secrets } from '../secrets.ts';
import { type ClientRequest, runClientCommand } from './client-command.ts';
import type { CommandResponse } from './idempotency.ts';

export const SAVE_LOCALE_COMMAND = 'save_locale';

export interface AccountLocaleDependencies {
  unitOfWork: UnitOfWork;
  secrets: Secrets;
}

/** Guarda el idioma de la cuenta de la sesión. */
export function saveLocale(
  dependencies: AccountLocaleDependencies,
  request: ClientRequest & AccountLocale,
  trace: RequestTrace,
): Promise<CommandResponse> {
  const { accountId, locale } = request;
  return runClientCommand(
    dependencies,
    SAVE_LOCALE_COMMAND,
    request,
    trace,
    async ({ accounts }) => {
      await accounts.saveLocale(accountId, locale);
      const response: AccountLocale = { locale };
      return { status: 200, body: JSON.stringify(response) };
    },
  );
}
