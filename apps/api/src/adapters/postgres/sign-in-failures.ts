import { SIGN_IN_FAILURES_RESET_HOURS } from '@katinails/domain';
import type { TransactionSql } from 'postgres';
import type { SignInFailureRepository } from '../../ports/repositories.ts';

interface Row {
  bucket: string;
  failures: number;
  last_failed_at: Date;
}

export function createSignInFailureRepository(tx: TransactionSql): SignInFailureRepository {
  return {
    async lock({ ip, email }) {
      // Una por una y sobre la huella: la fila puede no existir todavía.
      for (const bucket of [ip, email]) {
        await tx`select pg_advisory_xact_lock(hashtextextended(${`sign_in:${bucket}`}, 0))`;
      }
      // Aparte del bloqueo: así lee lo que guardó quien lo tenía, y la hora es la de después.
      const rows = await tx<Row[]>`
        select bucket, failures, last_failed_at
        from private.sign_in_failures where bucket in ${tx([ip, email])}`;
      const [clock] = await tx<{ now: Date }[]>`select clock_timestamp() as now`;
      if (!clock) throw new Error('La base no dio la hora.');
      const counterOf = (bucket: string) => {
        const row = rows.find((other) => other.bucket === bucket);
        return row && { failures: row.failures, lastFailedAt: row.last_failed_at };
      };
      return { now: clock.now, ip: counterOf(ip), email: counterOf(email) };
    },

    async save(bucket, counter) {
      if (!counter) {
        await tx`delete from private.sign_in_failures where bucket = ${bucket}`;
        return;
      }
      await tx`
        insert into private.sign_in_failures (bucket, failures, last_failed_at)
        values (${bucket}, ${counter.failures}, ${counter.lastFailedAt})
        on conflict (bucket) do update
        set failures = excluded.failures, last_failed_at = excluded.last_failed_at`;
    },

    async deleteExpired() {
      // Salta las filas que otra solicitud ya tomó: ninguna espera a otra por ellas.
      await tx`
        delete from private.sign_in_failures where bucket = any (array(
          select bucket from private.sign_in_failures
          where last_failed_at
            <= statement_timestamp() - make_interval(hours => ${SIGN_IN_FAILURES_RESET_HOURS})
          order by last_failed_at limit 100
          for update skip locked))`;
    },
  };
}
