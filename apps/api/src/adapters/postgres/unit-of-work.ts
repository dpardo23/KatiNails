import postgres from 'postgres';
import type { UnitOfWork } from '../../ports/repositories.ts';
import { createAccountRepository } from './accounts.ts';
import { createIdempotencyRepository } from './idempotency.ts';
import { createAuditLog, createOutbox, createRateLimiter } from './support.ts';

interface Options {
  databaseUrl: string;
  isLocal: boolean;
}

/** Transacciones con `api_writer`, el único rol que escribe. Un solo cliente por instancia. */
export function createUnitOfWork({ databaseUrl, isLocal }: Options): UnitOfWork {
  const sql = postgres(databaseUrl, {
    max: 1,
    // El pooler reparte cada transacción: nada puede quedar en la conexión.
    prepare: false,
    fetch_types: false,
    ssl: isLocal ? false : 'require',
    connect_timeout: 10,
    idle_timeout: 60,
    // Los avisos de Postgres no van al registro.
    onnotice: () => undefined,
  });

  return {
    async run(work) {
      const result = await sql.begin(async (tx) => {
        await tx.unsafe("set local role api_writer; set local statement_timeout = '10s'");
        const value = await work({
          idempotency: createIdempotencyRepository(tx),
          rateLimiter: createRateLimiter(tx),
          accounts: createAccountRepository(tx),
          outbox: createOutbox(tx),
          audit: createAuditLog(tx),
          async actAsClient(accountId) {
            const claims = { sub: accountId, role: 'authenticated', user_role: 'client' };
            await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
          },
        });
        // En un objeto: `begin` trata distinto a un arreglo.
        return { value };
      });
      return result.value;
    },
  };
}
