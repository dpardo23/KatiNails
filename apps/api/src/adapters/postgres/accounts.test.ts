import { parseRegistration } from '@katinails/contracts';
import type { TransactionSql } from 'postgres';
import { describe, expect, it } from 'vitest';
import { form } from '../../testing/registration-setup.ts';
import { createAccountRepository } from './accounts.ts';

/** Transacción de mentira: el contacto choca y la base dice por qué dato. */
function conflictingTransaction(row: { email_taken: boolean; phone_taken: boolean }) {
  const statements: string[] = [];
  const tx = (strings: TemplateStringsArray | object) => {
    if (!('raw' in strings)) return {};
    const statement = strings.join('?');
    statements.push(statement);
    const isContact = statement.includes('insert into public.profile_contacts');
    return Promise.resolve(Object.assign([row], { count: isContact ? 0 : 1 }));
  };
  tx.json = (value: unknown) => value;
  return { tx: tx as unknown as TransactionSql, statements };
}

describe('HU-CUE-001 · duplicados por carrera', () => {
  it.each([
    [{ email_taken: true, phone_taken: false }, 'email_taken'],
    [{ email_taken: false, phone_taken: true }, 'phone_taken'],
    [{ email_taken: false, phone_taken: false }, 'El contacto no se guardó.'],
  ])('HU-CUE-001 · con %j aborta con "%s" y no guarda nada más', async (row, message) => {
    const { tx, statements } = conflictingTransaction(row);
    const parsed = parseRegistration(form);
    if (!parsed.ok) throw new Error('formulario inválido');
    const account = {
      accountId: 'id-1',
      form: parsed.data,
      emailNormalized: 'anaperez@gmail.com',
      legalVersion: '3.0.0',
      device: { type: 'mobile', os: 'Android', browser: 'Firefox' },
    };
    await expect(createAccountRepository(tx).create(account)).rejects.toThrow(message);
    expect(statements.join()).toContain('on conflict do nothing');
    expect(statements.join()).not.toContain('legal_acceptances');
  });
});
