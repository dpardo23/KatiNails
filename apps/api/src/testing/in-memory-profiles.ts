import { ApiError } from '../errors.ts';
import type { AccountRepository, NewAccount } from '../ports/repositories.ts';
import { addAccount, type LegalState } from './in-memory-legal.ts';

type Profiles = Pick<
  AccountRepository,
  | 'isEmailTaken'
  | 'isPhoneTaken'
  | 'hasProfile'
  | 'findGoogleEmail'
  | 'create'
  | 'createProfile'
  | 'saveLocale'
>;

/** Perfiles y contactos: cada clienta escribe solo el suyo. */
export function inMemoryProfiles(
  state: LegalState,
  actor: () => string | null,
  googleEmail: string | null,
  does: (operation: string) => Promise<void>,
): Profiles {
  const has = (isSame: (account: NewAccount) => boolean) => state.accounts.some(isSame);
  const save = (account: NewAccount) => {
    const { accountId, emailNormalized, form } = account;
    if (actor() !== accountId) throw new Error('row-level security');
    if (has((other) => other.accountId === accountId)) throw new ApiError('profile_already_exists');
    if (form.phone && has((other) => other.form.phone === form.phone)) {
      throw new ApiError('phone_taken');
    }
    if (has((other) => other.emailNormalized === emailNormalized)) {
      throw new ApiError('email_taken');
    }
    addAccount(state, account);
  };

  return {
    isEmailTaken: async (emailNormalized) => {
      await does('isEmailTaken');
      return has((account) => account.emailNormalized === emailNormalized);
    },
    isPhoneTaken: async (phone) => {
      await does('isPhoneTaken');
      return has((account) => account.form.phone === phone);
    },
    hasProfile: async (accountId) => {
      await does('hasProfile');
      if (actor() !== accountId) throw new Error('row-level security');
      return has((account) => account.accountId === accountId);
    },
    findGoogleEmail: async () => {
      await does('findGoogleEmail');
      return googleEmail;
    },
    create: async (account) => {
      await does('create');
      save(account);
    },
    createProfile: async (account) => {
      await does('createProfile');
      save(account);
    },
    saveLocale: async (accountId, locale) => {
      await does('saveLocale');
      const account = state.accounts.find((other) => other.accountId === accountId);
      if (!account || actor() !== accountId) throw new ApiError('forbidden');
      account.form.locale = locale;
    },
  };
}
