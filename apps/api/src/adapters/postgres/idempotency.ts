// cspell:ignore fkey
import type { TransactionSql } from 'postgres';
import { ApiError } from '../../errors.ts';
import type { IdempotencyRepository, StoredRequest } from '../../ports/repositories.ts';

interface Row {
  request_hash: string;
  status: StoredRequest['status'];
  is_stale: boolean;
  resource_id: string | null;
  response_status: number | null;
  response: string | null;
}

/** La sesión es de una cuenta que ya no existe: su token dura hasta una hora más que ella. */
function rejectDeletedAccount(error: unknown): never {
  const { code, constraint_name } = error as { code?: unknown; constraint_name?: unknown };
  if (code === '23503' && constraint_name === 'command_idempotency_user_id_fkey') {
    throw new ApiError('unauthorized');
  }
  throw error;
}

// Cada llave es de la usuaria de los claims. Los comandos públicos no tienen: `user_id is null`.
// `updated_at` marca el turno, en texto para no perder los microsegundos.
export function createIdempotencyRepository(
  tx: TransactionSql,
  currentUser: () => string | null,
): IdempotencyRepository {
  // Dos formas y no `is not distinct from`: así las dos usan el índice de la llave.
  const isOwn = () => {
    const userId = currentUser();
    return userId === null ? tx`user_id is null` : tx`user_id = ${userId}`;
  };

  return {
    async find(key) {
      const [row] = await tx<Row[]>`
        select request_hash, status, resource_id, response_status, response,
          updated_at < clock_timestamp() - interval '5 minutes' as is_stale
        from private.command_idempotency
        where ${isOwn()} and key = ${key}
        for update`;
      if (!row) return undefined;
      const { response_status: status, response: body } = row;
      return {
        requestHash: row.request_hash,
        status: row.status,
        isStale: row.is_stale,
        resourceId: row.resource_id,
        response: status === null || body === null ? null : { status, body },
      };
    },

    async insert(command, key, requestHash) {
      const [row] = await tx<{ lease: string }[]>`
        insert into private.command_idempotency (user_id, command, key, request_hash, status)
        values (${currentUser()}, ${command}, ${key}, ${requestHash}, 'in_progress')
        on conflict (user_id, key) do nothing
        returning updated_at::text as lease`.catch(rejectDeletedAccount);
      return row && { key, lease: row.lease };
    },

    async retake(key) {
      const [row] = await tx<{ lease: string }[]>`
        update private.command_idempotency
        set status = 'in_progress', response_status = null, response = null,
          updated_at = clock_timestamp()
        where ${isOwn()} and key = ${key}
        returning updated_at::text as lease`;
      if (!row) throw new Error('La llave no se pudo retomar.');
      return { key, lease: row.lease };
    },

    async saveResource({ key, lease }, resourceId) {
      const { count } = await tx`
        update private.command_idempotency set resource_id = ${resourceId}
        where ${isOwn()} and key = ${key}
          and status = 'in_progress' and updated_at = ${lease}::text::timestamptz`;
      return count === 1;
    },

    async complete({ key, lease }, { status, body }) {
      const { count } = await tx`
        update private.command_idempotency
        set status = 'done', response_status = ${status}, response = ${body},
          updated_at = clock_timestamp()
        where ${isOwn()} and key = ${key}
          and status = 'in_progress' and updated_at = ${lease}::text::timestamptz`;
      return count === 1;
    },

    async release({ key, lease }) {
      const { count } = await tx`
        update private.command_idempotency
        set status = 'failed', updated_at = clock_timestamp()
        where ${isOwn()} and key = ${key}
          and status = 'in_progress' and updated_at = ${lease}::text::timestamptz`;
      return count === 1;
    },
  };
}
