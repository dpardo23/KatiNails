import { CONSENT_TYPES } from '@katinails/domain';
import type { TransactionSql } from 'postgres';
import { ApiError } from '../../errors.ts';
import type { AccountRepository, NewAccount } from '../../ports/repositories.ts';

const UNIQUE_VIOLATION = '23505';
const DOCUMENTS = ['terms', 'privacy'];

/** Dos registros a la vez: la base rechaza al segundo y aquí se sabe por qué dato. */
export function translateDuplicate(error: unknown): unknown {
  const { code, constraint_name: constraint } = error as {
    code?: string;
    constraint_name?: string;
  };
  if (code !== UNIQUE_VIOLATION) return error;
  if (constraint === 'profile_contacts_email_normalized_key') return new ApiError('email_taken');
  if (constraint === 'profile_contacts_client_phone_key') return new ApiError('phone_taken');
  return error;
}

async function insertAccount(tx: TransactionSql, account: NewAccount): Promise<void> {
  const { accountId, form, emailNormalized, legalVersion, device } = account;
  const { locale, ageDeclaration } = form;
  const profileId = crypto.randomUUID();
  const acceptances = DOCUMENTS.map((document) => ({
    user_id: accountId,
    document,
    version: legalVersion,
    locale,
    device: tx.json({ ...device }),
    age_declaration: ageDeclaration,
  }));
  const consents = CONSENT_TYPES.map((type) => ({
    user_id: accountId,
    type,
    granted: form.consents[type],
  }));

  await tx`insert into public.user_roles (user_id, role) values (${accountId}, 'client')`;
  await tx`
    insert into public.profiles
      (id, user_id, status, first_names, paternal_last_name, maternal_last_name, locale)
    values (${profileId}, ${accountId}, 'active', ${form.firstNames},
      ${form.paternalLastName || null}, ${form.maternalLastName || null}, ${locale})`;
  await tx`
    insert into public.profile_contacts (profile_id, phone, email, email_normalized)
    values (${profileId}, ${form.phone}, ${form.email}, ${emailNormalized})`;
  await tx`insert into public.legal_acceptances ${tx(acceptances)}`;
  await tx`insert into public.consents ${tx(consents)}`;
}

export function createAccountRepository(tx: TransactionSql): AccountRepository {
  return {
    async findConflicts(emailNormalized, phone) {
      const [row] = await tx<{ email_taken: boolean; phone_taken: boolean }[]>`
        select email_taken, phone_taken
        from private.registration_conflicts(${emailNormalized}, ${phone})`;
      if (!row) throw new Error('La búsqueda de duplicados no respondió.');
      return { emailTaken: row.email_taken, phoneTaken: row.phone_taken };
    },

    async create(account) {
      try {
        await insertAccount(tx, account);
      } catch (error) {
        throw translateDuplicate(error);
      }
    },
  };
}
