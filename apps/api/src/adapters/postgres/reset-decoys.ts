import { VERIFICATION_CODE_LIFETIME_MINUTES } from '@katinails/domain';
import type { TransactionSql } from 'postgres';
import type { ResetDecoyRepository } from '../../ports/repositories.ts';

interface Row {
  attempts: number;
  expires_at: Date;
  now: Date;
}

export function createResetDecoyRepository(tx: TransactionSql): ResetDecoyRepository {
  return {
    async lock(bucket) {
      const locked = await tx`
        select from private.password_reset_decoys where bucket = ${bucket} for update`;
      if (locked.length === 0) return undefined;
      // Aparte del bloqueo: la hora es la de después.
      const [row] = await tx<Row[]>`
        select attempts, expires_at, clock_timestamp() as now
        from private.password_reset_decoys where bucket = ${bucket}`;
      return row && { attempts: row.attempts, expiresAt: row.expires_at, now: row.now };
    },

    async restart(bucket) {
      await tx`
        insert into private.password_reset_decoys (bucket) values (${bucket})
        on conflict (bucket) do update
        set attempts = 0, created_at = statement_timestamp(),
          expires_at = statement_timestamp()
            + make_interval(mins => ${VERIFICATION_CODE_LIFETIME_MINUTES})`;
    },

    async setAttempts(bucket, attempts) {
      const { count } = await tx`
        update private.password_reset_decoys set attempts = ${attempts} where bucket = ${bucket}`;
      if (count !== 1) throw new Error('El intento no se contó.');
    },

    async deleteExpired() {
      // Salta las filas que otra solicitud ya tomó: ninguna espera a otra por ellas.
      await tx`
        delete from private.password_reset_decoys where bucket = any (array(
          select bucket from private.password_reset_decoys
          where expires_at <= statement_timestamp()
          order by expires_at limit 100
          for update skip locked))`;
    },
  };
}
