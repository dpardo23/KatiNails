import { parseRegistration } from '@katinails/contracts';
import type { TransactionSql } from 'postgres';
import { describe, expect, it } from 'vitest';
import { form } from '../../testing/registration-setup.ts';
import { createAccountRepository } from './accounts.ts';

type Table = 'profiles' | 'profile_contacts';

/** Transacción de mentira: un insert choca y la base dice qué dato ya estaba tomado. */
function conflictingTransaction(
  taken?: 'email' | 'phone' | 'email y phone',
  table: Table = 'profile_contacts',
) {
  const statements: string[] = [];
  const tx = (strings: TemplateStringsArray | object) => {
    if (!('raw' in strings)) return {};
    const statement = strings.join('?');
    statements.push(statement);
    const isConflict = new RegExp(`insert into public\\.${table}\\s`).test(statement);
    const asked = /is_(?:client_)?(email|phone)_taken/.exec(statement)?.[1];
    const row = { taken: asked !== undefined && taken?.includes(asked) === true };
    return Promise.resolve(Object.assign([row], { count: isConflict ? 0 : 1 }));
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
      const { tx, statements } = conflictingTransaction(taken ? 'email' : undefined);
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

describe('HU-CUE-020 · perfil de una cuenta de Google', () => {
  const account = {
    accountId: 'id-1',
    form: {
      firstNames: 'Ana',
      lastNames: 'Pérez',
      email: 'ana@gmail.com',
      phone: '+59171234567',
      ageDeclaration: 'adult',
      locale: 'es',
    },
    emailNormalized: 'ana@gmail.com',
    legalVersion: '3.0.0',
    device: { type: 'mobile', os: 'Android', browser: 'Firefox' },
  } as const;

  it.each([
    ['profiles', undefined, 'profile_already_exists'],
    ['profile_contacts', 'phone', 'phone_taken'],
    ['profile_contacts', 'email', 'email_taken'],
    ['profile_contacts', 'email y phone', 'email_taken'],
    ['profile_contacts', undefined, 'El contacto no se guardó.'],
  ] as const)(
    'HU-CUE-020 · si choca %s (%s), aborta con "%s" y no guarda las aceptaciones',
    async (table, taken, message) => {
      const { tx, statements } = conflictingTransaction(taken, table);
      const saving = createAccountRepository(tx).createProfile(account);
      await expect(saving).rejects.toThrow(message);
      const inserts = statements.filter((statement) => statement.includes('insert into'));
      expect(inserts.every((statement) => statement.includes('on conflict do nothing'))).toBe(true);
      expect(statements.join()).not.toContain('legal_acceptances');
    },
  );

  it('HU-CUE-020 · no escribe el rol: la cuenta ya nació con el suyo', async () => {
    const statements: string[] = [];
    const tx = (strings: TemplateStringsArray | object) => {
      if ('raw' in strings) statements.push(strings.join('?'));
      return Promise.resolve(Object.assign([], { count: 1 }));
    };
    tx.json = (value: unknown) => value;
    await createAccountRepository(tx as unknown as TransactionSql).createProfile(account);
    expect(statements).toHaveLength(3);
    expect(statements.join()).not.toContain('user_roles');
  });
});

describe('HU-GEN-007 · idioma de la cuenta', () => {
  it('HU-CUE-020 · lanza forbidden si no cambió exactamente una fila', async () => {
    const save = (count: number) => {
      const tx = () => Promise.resolve(Object.assign([], { count }));
      return createAccountRepository(tx as unknown as TransactionSql).saveLocale('id-1', 'en');
    };
    await expect(save(1)).resolves.toBeUndefined();
    await expect(save(0)).rejects.toThrow('forbidden');
  });
});

describe('HU-CUE-008 · aceptar documentos', () => {
  it('HU-CUE-008 · los guarda en una sola sentencia y no falla si ya estaban', async () => {
    const { tx, statements } = conflictingTransaction();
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
