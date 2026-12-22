import type { TransactionSql } from 'postgres';
import type { AuditLog, Outbox, RateLimiter } from '../../ports/repositories.ts';

export function createRateLimiter(tx: TransactionSql): RateLimiter {
  return {
    async consume(bucket, { maxHits, windowSeconds }) {
      const [row] = await tx<{ retry_after: number }[]>`
        select private.consume_rate_limit(${bucket}, ${maxHits}, ${windowSeconds}) as retry_after`;
      if (!row) throw new Error('El límite de uso no respondió.');
      return row.retry_after;
    },
  };
}

export function createOutbox(tx: TransactionSql): Outbox {
  return {
    async publish(events) {
      // Una por una y sin "returning": el rol puede insertar, no leer.
      for (const { event, payload } of events) {
        await tx`
          insert into public.outbox (event, payload) values (${event}, ${tx.json({ ...payload })})`;
      }
    },
  };
}

export function createAuditLog(tx: TransactionSql): AuditLog {
  return {
    async record({ action, entityType, entityId, requestId, device, details }) {
      await tx`
        select private.record_audit(${action}, ${entityType}, ${entityId}, ${requestId},
          ${tx.json({ ...device })}, ${tx.json(details)})`;
    },
  };
}
