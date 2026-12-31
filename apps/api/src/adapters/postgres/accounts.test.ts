import { parseRegistration } from '@katinails/contracts';
import type { TransactionSql } from 'postgres';
import { describe, expect, it } from 'vitest';
import { form } from '../../testing/registration-setup.ts';
import { createAccountRepository } from './accounts.ts';

/** Transacción de mentira: el contacto choca y la base dice si fue por el correo. */
function conflictingTransaction(taken: boolean) {
  const statements: string[] = [];
  const tx = (strings: TemplateStringsArray | object) => {
    if (!('raw' in strings)) return {};
    const statement = strings.join('?');
    statements.push(statement);
    const isContact = statement.includes('insert into public.profile_contacts');
    return Promise.resolve(Object.assign([{ taken }], { count: isContact ? 0 : 1 }));
  };
  tx.json = (value: unknown) => value;
  return { tx: tx as unknown as TransactionSql, statements };
}

describe('HU-CUE-001 · duplicados por carrera', () => {
  it.each([
    [true, 'email_taken'],
    [false, 'El contacto no se guardó.'],
  ])(
    'HU-CUE-001 · con el correo tomado = %s, aborta con "%s" y no guarda nada más',
    async (taken, message) => {
      const { tx, statements } = conflictingTransaction(taken);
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
    },
  );
});

describe('HU-GEN-007 · idioma de la cuenta', () => {
  it('HU-GEN-007 · lanza si no cambió exactamente una fila', async () => {
    const save = (count: number) => {
      const tx = () => Promise.resolve(Object.assign([], { count }));
      return createAccountRepository(tx as unknown as TransactionSql).saveLocale('id-1', 'en');
    };
    await expect(save(1)).resolves.toBeUndefined();
    await expect(save(0)).rejects.toThrow('El idioma no se guardó.');
  });
});

describe('HU-CUE-008 · aceptar documentos', () => {
  it('HU-CUE-008 · los guarda en una sola sentencia y no falla si ya estaban', async () => {
    const { tx, statements } = conflictingTransaction(false);
    await createAccountRepository(tx).acceptLegal({
      accountId: 'id-1',
      documents: [
        { document: 'terms', version: '3.1.0' },
        { document: 'privacy', version: '3.1.0' },
      ],
      locale: 'es',
      ageDeclaration: 'adult',
      device: { type: 'mobile', os: 'Android', browser: 'Firefox' },
    });
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(
      /^insert into public\.legal_acceptances .* on conflict \(user_id, document, version\) do nothing$/,
    );
  });
});

describe('HU-CUE-005 · vínculo con Google', () => {
  const link = (rows: object[]) => {
    const tx = () => Promise.resolve(rows);
    const google = { sub: 'sub-1', email: 'ana@gmail.com', emailNormalized: 'ana@gmail.com' };
    return createAccountRepository(tx as unknown as TransactionSql).linkGoogle(google);
  };
  const account = { id: 'id-1', email: 'ana@gmail.com', hasProfile: true };

  it.each(['blocked', 'in_progress'])(
    'HU-CUE-005 · %s nunca trae una cuenta, aunque la fila tenga sus columnas',
    async (state) => {
      const empty = { id: null, email: null, hasProfile: false };
      expect(await link([{ ...empty, state }])).toStrictEqual({ state });
      expect(await link([{ ...account, state }])).toStrictEqual({ state });
    },
  );

  it('HU-CUE-005 · con cuenta la entrega, y sin filas no hay ninguna', async () => {
    const linked = { ...account, state: 'linked' };
    expect(await link([linked])).toStrictEqual(linked);
    expect(await link([])).toBeUndefined();
  });
});
