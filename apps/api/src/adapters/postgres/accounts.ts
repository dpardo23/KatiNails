import { CONSENT_TYPES } from '@katinails/domain';
import type { TransactionSql } from 'postgres';
import { ApiError } from '../../errors.ts';
import type {
  AccountRepository,
  NewAccount,
  OrphanRegistration,
} from '../../ports/repositories.ts';

const DOCUMENTS = ['terms', 'privacy'];

/** Devuelve `false` si otra cuenta ya tiene ese correo o ese celular. */
async function insertAccount(tx: TransactionSql, account: NewAccount): Promise<boolean> {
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
  // Sin "on conflict", Postgres escribiría el correo o el celular repetido en sus registros.
  const { count } = await tx`
    insert into public.profile_contacts (profile_id, phone, email, email_normalized)
    values (${profileId}, ${form.phone}, ${form.email}, ${emailNormalized})
    on conflict do nothing`;
  if (count === 0) return false;
  await tx`insert into public.legal_acceptances ${tx(acceptances)}`;
  await tx`insert into public.consents ${tx(consents)}`;
  return true;
}

export function createAccountRepository(tx: TransactionSql): AccountRepository {
  const findConflicts: AccountRepository['findConflicts'] = async (emailNormalized, phone) => {
    const [row] = await tx<{ email_taken: boolean; phone_taken: boolean }[]>`
      select email_taken, phone_taken
      from private.registration_conflicts(${emailNormalized}, ${phone})`;
    if (!row) throw new Error('La búsqueda de duplicados no respondió.');
    return { emailTaken: row.email_taken, phoneTaken: row.phone_taken };
  };

  return {
    findConflicts,

    async findOrphan(email, keyMark) {
      const [row] = await tx<{ id: string | null; state: OrphanRegistration['state'] }[]>`
        select id, state from private.find_orphan_registration(${email}, ${keyMark})`;
      if (!row) return null;
      if (row.state === 'in_progress') return { state: row.state };
      if (row.id === null) throw new Error('El alta a medias no trae su usuaria.');
      return { state: row.state, id: row.id };
    },

    async create(account) {
      if (await insertAccount(tx, account)) return;
      // Dos registros a la vez: el otro ya guardó. El error deshace la transacción.
      const { emailTaken, phoneTaken } = await findConflicts(
        account.emailNormalized,
        account.form.phone,
      );
      if (emailTaken) throw new ApiError('email_taken');
      if (phoneTaken) throw new ApiError('phone_taken');
      throw new Error('El contacto no se guardó.');
    },
  };
}
