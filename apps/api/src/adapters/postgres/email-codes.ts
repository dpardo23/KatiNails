import { type Locale, VERIFICATION_CODE_LIFETIME_MINUTES } from '@katinails/domain';
import type { TransactionSql } from 'postgres';
import type { EmailCodeRepository } from '../../ports/repositories.ts';

interface ContactRow {
  email: string | null;
  email_verified_at: Date | null;
  locale: Locale;
}

interface CodeRow {
  id: string;
  code_hash: Uint8Array;
  attempts: number;
  created_at: Date;
  expires_at: Date;
  now: Date;
}

export function createEmailCodeRepository(tx: TransactionSql): EmailCodeRepository {
  // Aparte del bloqueo: así lee lo que guardó quien lo tenía, y la hora es la de después.
  const find: EmailCodeRepository['find'] = async (accountId, kind) => {
    const [row] = await tx<CodeRow[]>`
      select id, code_hash, attempts, created_at, expires_at, clock_timestamp() as now
      from private.email_codes
      where user_id = ${accountId} and kind = ${kind}`;
    return (
      row && {
        id: row.id,
        hash: row.code_hash,
        attempts: row.attempts,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        now: row.now,
      }
    );
  };

  return {
    find,

    async lock(accountId, kind) {
      const locked = await tx`
        select from private.email_codes
        where user_id = ${accountId} and kind = ${kind} for update`;
      return locked.length === 0 ? undefined : find(accountId, kind);
    },

    async lockContact(accountId) {
      const [row] = await tx<ContactRow[]>`
        select c.email, c.email_verified_at, p.locale
        from public.profile_contacts c
        join public.profiles p on p.id = c.profile_id
        where p.user_id = ${accountId}
        for update of c`;
      if (!row?.email) throw new Error('La cuenta no tiene un correo.');
      return { email: row.email, emailVerifiedAt: row.email_verified_at, locale: row.locale };
    },

    async save(accountId, kind, { id, hash }) {
      // `now()` es de antes del bloqueo; `statement_timestamp()`, de después y la misma en las dos.
      const [row] = await tx<{ expires_at: Date }[]>`
        insert into private.email_codes (user_id, kind, id, code_hash)
        values (${accountId}, ${kind}, ${id}, ${hash})
        on conflict (user_id, kind) do update
        set id = excluded.id, code_hash = excluded.code_hash, attempts = 0,
          created_at = statement_timestamp(),
          expires_at = statement_timestamp()
            + make_interval(mins => ${VERIFICATION_CODE_LIFETIME_MINUTES})
        returning expires_at`;
      if (!row) throw new Error('El código no se guardó.');
      return row.expires_at;
    },

    async setAttempts(accountId, kind, attempts) {
      const { count } = await tx`
        update private.email_codes set attempts = ${attempts}
        where user_id = ${accountId} and kind = ${kind}`;
      if (count !== 1) throw new Error('El intento no se contó.');
    },

    async expire(accountId, kind) {
      const { count } = await tx`
        update private.email_codes set expires_at = statement_timestamp()
        where user_id = ${accountId} and kind = ${kind}`;
      if (count !== 1) throw new Error('El código no quedó vencido.');
    },

    async markVerified(accountId) {
      const { count } = await tx`
        update public.profile_contacts c set email_verified_at = clock_timestamp()
        from public.profiles p
        where p.id = c.profile_id and p.user_id = ${accountId}`;
      if (count !== 1) throw new Error('El correo no quedó verificado.');
    },
  };
}
