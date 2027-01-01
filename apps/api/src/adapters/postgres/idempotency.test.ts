// cspell:ignore fkey
import type { TransactionSql } from 'postgres';
import { expect, it } from 'vitest';
import { createIdempotencyRepository } from './idempotency.ts';

const OWNER_KEY = 'command_idempotency_user_id_fkey';

it.each([
  ['23503', OWNER_KEY, 'unauthorized'],
  ['23503', 'otra_fkey', 'falla de la base'],
  ['23514', OWNER_KEY, 'falla de la base'],
])('HU-CUE-020 · al tomar la llave, %s en %s da "%s"', async (code, constraint, message) => {
  const failure = Object.assign(new Error('falla de la base'), {
    code,
    constraint_name: constraint,
  });
  const tx = (() => Promise.reject(failure)) as unknown as TransactionSql;
  const repository = createIdempotencyRepository(tx, () => 'cuenta-borrada');
  await expect(repository.insert('comando', 'llave', 'huella')).rejects.toThrow(message);
});
