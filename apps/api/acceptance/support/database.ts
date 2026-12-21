// cspell:ignore plpgsql
import { randomUUID } from 'node:crypto';
import { runLocal } from './local-cli.ts';

// Todo el SQL de las pruebas está aquí. Solo observa y prepara datos en la base local.

/** La base recibió la sentencia y la rechazó (no es una falla de conexión). */
class SqlRejection extends Error {}

function text(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

async function execute(sql: string): Promise<string> {
  const args = ['db', 'query', '--local', '--agent', 'no', '--output-format', 'json', sql];
  try {
    return (await runLocal('supabase', args)).stdout;
  } catch (error) {
    const stdout = (error as { stdout?: string }).stdout ?? '';
    if (stdout.includes('"DbQueryExecError"')) throw new SqlRejection(stdout, { cause: error });
    throw error;
  }
}

/** Corre una consulta con una sola columna `result`, que es JSON convertido a texto. */
async function queryJson<T>(sql: string): Promise<T> {
  const [row] = JSON.parse(await execute(sql)) as { result: string }[];
  if (!row) throw new Error('La consulta no devolvió filas.');
  return JSON.parse(row.result) as T;
}

// Sin la tabla no hay nada que preparar: la prueba sigue y falla con la respuesta de la API.
async function hasContacts(): Promise<boolean> {
  return queryJson<boolean>(
    `select exists (select from information_schema.tables
      where table_schema = 'public' and table_name = 'profile_contacts')::text as result`,
  );
}

/** Cuántas usuarias y perfiles hay con ese correo, y cuántos perfiles con ese celular. */
export function countAccounts(form: { email: string; phone?: string }) {
  const email = text(form.email.toLowerCase());
  return queryJson<{ users: number; emails: number; phones: number }>(`
    select json_build_object(
      'users', (select count(*) from auth.users where lower(email) = ${email}),
      'emails', (select count(*) from public.profile_contacts where lower(email) = ${email}),
      'phones', (select count(*) from public.profile_contacts where phone = ${text(form.phone ?? '')})
    )::text as result`);
}

interface Acceptance {
  document: string;
  version: string;
  locale: string;
  device: Record<string, unknown>;
  age_declaration: string;
  accepted_at: string;
  recent: boolean;
}

export interface StoredAccount {
  roles: string[];
  profile: Record<string, string | null> | null;
  acceptances: Acceptance[];
  granted: { type: string; recent: boolean }[];
}

// `recent`: la fecha es la del servidor, a menos de un minuto de ahora.
const recent = (column: string) => `abs(extract(epoch from now() - ${column})) < 60 as recent`;

/** Lo que la base guarda de una cuenta. `granted`: consentimientos cuya última fila es otorgada. */
export function readAccount(accountId: string): Promise<StoredAccount> {
  const id = text(accountId);
  return queryJson<StoredAccount>(`
    select json_build_object(
      'roles', (select coalesce(json_agg(role), '[]') from public.user_roles where user_id = ${id}),
      'profile', (select row_to_json(p) from (
        select status, first_names, paternal_last_name, maternal_last_name, locale,
          email_verified_at, phone, email
        from public.profiles join public.profile_contacts on profile_id = id
        where user_id = ${id}) p),
      'acceptances', (select coalesce(json_agg(a), '[]') from (
        select document, version, locale, device, age_declaration, accepted_at,
          ${recent('accepted_at')}
        from public.legal_acceptances where user_id = ${id} order by document) a),
      'granted', (select coalesce(json_agg(json_build_object('type', type, 'recent', recent)), '[]')
        from (select distinct on (type) type, granted, ${recent('created_at')}
          from public.consents where user_id = ${id} order by type, created_at desc) c
        where granted)
    )::text as result`);
}

/** Cuántos códigos de verificación hay por enviar a ese correo. */
export function countVerificationRequests(email: string): Promise<number> {
  return queryJson<number>(`
    select count(*)::text as result from public.outbox
    where event = 'email_verification_requested' and payload->>'email' = ${text(email)}`);
}

/** Solicitudes que registraron la cuenta, y filas de toda la auditoría que contienen un texto. */
export function readAudit(accountId: string, needle: string) {
  return queryJson<{ requests: string[]; leaks: number }>(`
    select json_build_object(
      'requests', (select coalesce(json_agg(request_id), '[]') from public.audit_log
        where action = 'account_registered' and entity_id::text = ${text(accountId)}),
      'leaks', (select count(*) from public.audit_log a
        where position(${text(needle)} in a::text) > 0)
    )::text as result`);
}

/** Convierte una cuenta en una del personal. */
export async function makeEmployee(accountId: string): Promise<void> {
  await execute(
    `update public.user_roles set role = 'employee' where user_id = ${text(accountId)}`,
  );
}

/** Crea una cuenta sin activar: un perfil sin usuaria, con su celular. */
export async function createPendingAccount(phone: string): Promise<void> {
  if (!(await hasContacts())) return;
  const id = text(randomUUID());
  await execute(`
    with profile as (
      insert into public.profiles
        (id, status, first_names, paternal_last_name, maternal_last_name, locale)
      values (${id}, 'pending_activation', 'Rosa', 'Flores', 'Rojas', 'es')
      returning id)
    insert into public.profile_contacts (profile_id, phone) select id, ${text(phone)} from profile`);
}

/** Intenta cambiar y borrar una aceptación. Devuelve el motivo de cada rechazo, o null si pasó. */
export async function tamperWithAcceptance(
  accountId: string,
  document: string,
): Promise<(string | null)[]> {
  const row = `where user_id = ${text(accountId)} and document = ${text(document)}`;
  const reasons: (string | null)[] = [];
  for (const sql of [
    `update public.legal_acceptances set accepted_at = accepted_at - interval '1 day' ${row}`,
    `delete from public.legal_acceptances ${row}`,
  ]) {
    try {
      await execute(sql);
      reasons.push(null);
    } catch (error) {
      if (!(error instanceof SqlRejection)) throw error;
      reasons.push(error.message);
    }
  }
  return reasons;
}

/**
 * Mientras corre `action`, la base rechaza guardar el contacto con ese celular. `action` recibe el
 * texto de la excepción. Al terminar, pase lo que pase, la base queda como estaba.
 */
export async function whileContactFails<T>(
  phone: string,
  action: (exceptionText: string) => Promise<T>,
): Promise<T> {
  if (!(await hasContacts())) return action('');
  const name = `acceptance_reject_${randomUUID().replaceAll('-', '')}`;
  try {
    await execute(`
      create function public.${name}() returns trigger language plpgsql as $fn$
      begin
        if new.phone = ${text(phone)} then raise exception '${name}'; end if;
        return new;
      end $fn$`);
    await execute(`
      create trigger ${name} before insert or update on public.profile_contacts
      for each row execute function public.${name}()`);
    return await action(name);
  } finally {
    await execute(`drop function if exists public.${name}() cascade`);
  }
}
