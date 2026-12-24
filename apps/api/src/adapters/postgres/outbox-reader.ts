import type { OutboxReader, PendingEvent } from '../../ports/pending-events.ts';
import { type ConnectionOptions, connect } from './connection.ts';

/** Transacciones con el rol propio de `outbox-dispatch`: solo lee y cierra eventos. */
export function createOutboxReader(options: ConnectionOptions): OutboxReader {
  const sql = connect(options);

  return {
    async run(work) {
      const result = await sql.begin(async (tx) => {
        await tx.unsafe("set local statement_timeout = '10s'");
        const value = await work({
          async readNonce(id) {
            const [row] = await tx<{ nonce: string }[]>`
              select encode(dispatch_nonce, 'hex') as nonce
              from public.outbox
              where id = ${id} and sent_at is null and discard_reason is null
                and dispatch_nonce is not null`;
            return row?.nonce;
          },
          async take(id, nonce) {
            const [row] = await tx<PendingEvent[]>`
              select event, payload
              from public.outbox
              where id = ${id} and sent_at is null and discard_reason is null
                and dispatch_nonce = decode(${nonce}, 'hex')
              for update skip locked`;
            return row;
          },
          async isReplaced(id) {
            const rows = await tx`
              select from public.outbox o
              join public.outbox newer on newer.id > o.id and newer.event = o.event
                and newer.payload ->> 'accountId' = o.payload ->> 'accountId'
              where o.id = ${id}
              limit 1`;
            return rows.length > 0;
          },
          async close(id, discardReason) {
            const { count } = await tx`
              update public.outbox
              set sent_at = case when ${discardReason}::text is null then now() end,
                discard_reason = ${discardReason}::text,
                dispatch_nonce = null,
                payload = payload - 'sealedCode'
              where id = ${id}`;
            if (count !== 1) throw new Error('El evento no se cerró.');
          },
        });
        // En un objeto: `begin` trata distinto a un arreglo.
        return { value };
      });
      return result.value;
    },
  };
}
