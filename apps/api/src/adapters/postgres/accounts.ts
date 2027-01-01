import { LEGAL_DOCUMENTS } from '@katinails/domain';
import type { TransactionSql } from 'postgres';
import { ApiError } from '../../errors.ts';
import type {
  AccountRepository,
  LegalAcceptance,
  LegalStatus,
  LinkedAccount,
  NewAccount,
  OrphanRegistration,
  ResetAccount,
} from '../../ports/repositories.ts';

/** Todas en una sentencia. La que ya estaba queda como estaba; un choque de otra llave sí falla. */
async function insertAcceptances(tx: TransactionSql, acceptance: LegalAcceptance): Promise<void> {
  const { accountId, documents, locale, ageDeclaration, device } = acceptance;
  const rows = documents.map(({ document, version }) => ({
    user_id: accountId,
    document,
    version,
    locale,
    device: tx.json({ ...device }),
    age_declaration: ageDeclaration,
  }));
  await tx`insert into public.legal_acceptances ${tx(rows)} on conflict (user_id, document, version) do nothing`;
}

async function isEmailTaken(tx: TransactionSql, emailNormalized: string): Promise<boolean> {
  const [row] = await tx<{ taken: boolean }[]>`
    select private.is_email_taken(${emailNormalized}) as taken`;
  if (!row) throw new Error('La búsqueda de duplicados no respondió.');
  return row.taken;
}

async function isPhoneTaken(tx: TransactionSql, phone: string): Promise<boolean> {
  const [row] = await tx<{ taken: boolean }[]>`
    select private.is_client_phone_taken(${phone}) as taken`;
  if (!row) throw new Error('La búsqueda de duplicados no respondió.');
  return row.taken;
}

/**
 * Perfil, contacto y aceptaciones. Si otro pedido guardó lo mismo a la vez, lanza: el error deshace
 * la transacción.
 */
async function insertAccount(tx: TransactionSql, account: NewAccount): Promise<void> {
  const { accountId, form, emailNormalized, legalVersion, device } = account;
  const { locale, ageDeclaration } = form;
  const profileId = crypto.randomUUID();
  const documents = LEGAL_DOCUMENTS.map((document) => ({ document, version: legalVersion }));

  const profile = await tx`
    insert into public.profiles
      (id, user_id, status, first_names, last_names, locale)
    values (${profileId}, ${accountId}, 'active', ${form.firstNames}, ${form.lastNames}, ${locale})
    on conflict do nothing`;
  if (profile.count === 0) throw new ApiError('profile_already_exists');
  // Sin "on conflict", Postgres escribiría el correo o el celular repetido en sus registros.
  const contact = await tx`
    insert into public.profile_contacts (profile_id, phone, email, email_normalized)
    values (${profileId}, ${form.phone ?? null}, ${form.email}, ${emailNormalized})
    on conflict do nothing`;
  if (contact.count === 0) {
    if (form.phone && (await isPhoneTaken(tx, form.phone))) throw new ApiError('phone_taken');
    if (await isEmailTaken(tx, emailNormalized)) throw new ApiError('email_taken');
    throw new Error('El contacto no se guardó.');
  }
  await insertAcceptances(tx, { accountId, documents, locale, ageDeclaration, device });
}

export function createAccountRepository(tx: TransactionSql): AccountRepository {
  return {
    isEmailTaken: (emailNormalized) => isEmailTaken(tx, emailNormalized),

    isPhoneTaken: (phone) => isPhoneTaken(tx, phone),

    async hasProfile(accountId) {
      const rows = await tx`select from public.profiles where user_id = ${accountId}`;
      return rows.length > 0;
    },

    async findGoogleEmail() {
      const [row] = await tx<{ email: string | null }[]>`
        select private.google_registrant_email() as email`;
      return row?.email ?? null;
    },

    async findOrphan(email, keyMark) {
      const [row] = await tx<{ id: string | null; state: OrphanRegistration['state'] }[]>`
        select id, state from private.find_orphan_registration(${email}, ${keyMark})`;
      if (!row) return null;
      if (row.state === 'in_progress') return { state: row.state };
      if (row.id === null) throw new Error('El alta a medias no trae su usuaria.');
      return { state: row.state, id: row.id };
    },

    async create(account) {
      await tx`
        insert into public.user_roles (user_id, role) values (${account.accountId}, 'client')`;
      await insertAccount(tx, account);
    },

    createProfile: (account) => insertAccount(tx, account),

    async saveLocale(accountId, locale) {
      const { count } = await tx`
        update public.profiles set locale = ${locale} where user_id = ${accountId}`;
      // Sin perfil todavía. RLS tampoco da error: solo toca cero filas.
      if (count !== 1) throw new ApiError('forbidden');
    },

    async findLegalStatus(accountId) {
      const [row] = await tx<LegalStatus[]>`
        select p.locale, a.age_declaration as "ageDeclaration", (
          select coalesce(
            json_agg(json_build_object('document', v.document, 'version', v.version)), '[]')
          from public.current_legal_versions v
        ) as current
        from public.profiles p
        join public.legal_acceptances a on a.user_id = p.user_id
        where p.user_id = ${accountId}
        order by a.accepted_at desc, a.id desc
        limit 1`;
      return row;
    },

    acceptLegal: (acceptance) => insertAcceptances(tx, acceptance),

    async isEmailVerified(accountId) {
      const [row] = await tx<{ verified: boolean }[]>`
        select c.email_verified_at is not null as verified
        from public.profile_contacts c
        join public.profiles p on p.id = c.profile_id
        where p.user_id = ${accountId}`;
      return row?.verified ?? false;
    },

    async findForReset(email) {
      const [row] = await tx<ResetAccount[]>`
        select id, role, locale, first_names as "firstNames", last_names as "lastNames", phone
        from private.find_password_reset_account(${email})`;
      return row;
    },

    async linkGoogle({ sub, email, emailNormalized }) {
      const [row] = await tx<(LinkedAccount | { state: 'blocked' | 'in_progress' })[]>`
        select id, email, state, has_profile as "hasProfile"
        from private.link_google_account(${sub}, ${email}, ${emailNormalized})`;
      // Un rechazo trae las demás columnas, a veces en null: solo sale su estado.
      if (row?.state === 'blocked' || row?.state === 'in_progress') return { state: row.state };
      return row;
    },

    async finishGoogle(sub) {
      await tx`select private.finish_google_sign_in(${sub})`;
    },
  };
}
