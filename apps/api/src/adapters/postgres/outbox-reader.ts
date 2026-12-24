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
          async take(id) {
            const [row] = await tx<PendingEvent[]>`
              select event, payload, encode(dispatch_nonce, 'hex') as nonce
              from public.outbox
              where id = ${id} and sent_at is null and discard_reason is null
                and dispatch_nonce is not null
              for update skip locked`;
            return row;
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
