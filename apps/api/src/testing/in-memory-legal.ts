import { LEGAL_DOCUMENTS, type LegalVersion } from '@katinails/domain';
import type { AccountRepository, LegalAcceptance, NewAccount } from '../ports/repositories.ts';

type StoredAcceptance = Omit<LegalAcceptance, 'documents'> & LegalVersion;

export interface LegalState {
  accounts: NewAccount[];
  /** Las vigentes. */
  legalVersions: LegalVersion[];
  /** De la primera a la última. */
  acceptances: StoredAcceptance[];
}

export const INITIAL_LEGAL: LegalState = {
  accounts: [],
  legalVersions: LEGAL_DOCUMENTS.map((document) => ({ document, version: '3.0.0' })),
  acceptances: [],
};

/** Guarda una cuenta nueva con los documentos que aceptó al registrarse. */
export function addAccount({ accounts, acceptances }: LegalState, account: NewAccount): void {
  const { accountId, device, legalVersion: version, form } = account;
  const { locale, ageDeclaration } = form;
  const acceptance = { accountId, device, locale, ageDeclaration, version };
  accounts.push(account);
  acceptances.push(...LEGAL_DOCUMENTS.map((document) => ({ ...acceptance, document })));
}

export const inMemoryLegal = (
  state: LegalState,
  actor: () => string | null,
  does: (operation: string) => Promise<void>,
): Pick<AccountRepository, 'findLegalStatus' | 'acceptLegal'> => ({
  findLegalStatus: async (accountId) => {
    await does('findLegalStatus');
    if (actor() !== accountId) throw new Error('row-level security');
    const account = state.accounts.find((other) => other.accountId === accountId);
    const last = state.acceptances.findLast((other) => other.accountId === accountId);
    if (!account || !last) return undefined;
    const { locale } = account.form;
    return { current: state.legalVersions, locale, ageDeclaration: last.ageDeclaration };
  },
  acceptLegal: async ({ documents, ...acceptance }) => {
    await does('acceptLegal');
    if (actor() !== acceptance.accountId) throw new Error('row-level security');
    const isStored = ({ document, version }: LegalVersion) =>
      state.acceptances.some(
        (other) =>
          other.accountId === acceptance.accountId &&
          other.document === document &&
          other.version === version,
      );
    const added = documents.filter((item) => !isStored(item));
    state.acceptances.push(...added.map((item) => ({ ...acceptance, ...item })));
  },
});
