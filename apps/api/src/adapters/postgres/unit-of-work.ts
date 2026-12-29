import type { UnitOfWork } from '../../ports/repositories.ts';
import { createAccountRepository } from './accounts.ts';
import { type ConnectionOptions, connect } from './connection.ts';
import { createEmailCodeRepository } from './email-codes.ts';
import { createIdempotencyRepository } from './idempotency.ts';
import { createResetDecoyRepository } from './reset-decoys.ts';
import { createSignInFailureRepository } from './sign-in-failures.ts';
import { createAuditLog, createOutbox, createRateLimiter } from './support.ts';

/** Transacciones con `api_writer`, el único rol que escribe. */
export function createUnitOfWork(options: ConnectionOptions): UnitOfWork {
  const sql = connect(options);

  return {
    async run(work) {
      const result = await sql.begin(async (tx) => {
        await tx.unsafe("set local role api_writer; set local statement_timeout = '10s'");
        let userId: string | null = null;
        const value = await work({
          idempotency: createIdempotencyRepository(tx, () => userId),
          rateLimiter: createRateLimiter(tx),
          accounts: createAccountRepository(tx),
          emailCodes: createEmailCodeRepository(tx),
          resetDecoys: createResetDecoyRepository(tx),
          signInFailures: createSignInFailureRepository(tx),
          outbox: createOutbox(tx),
          audit: createAuditLog(tx),
          async actAsClient(accountId) {
            const claims = { sub: accountId, role: 'authenticated', user_role: 'client' };
            await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
            userId = accountId;
          },
        });
        // En un objeto: `begin` trata distinto a un arreglo.
        return { value };
      });
      return result.value;
    },
  };
}
