// cspell:ignore plpgsql
import { createHash, randomUUID } from 'node:crypto';
import { LOST_REQUEST } from './api.ts';
import { runLocal } from './local-cli.ts';

// Todo el SQL de las pruebas está aquí. Solo observa y prepara datos en la base local.

/** La base recibió la sentencia y la rechazó (no es una falla de conexión). */
class SqlRejection extends Error {}

export function text(value: string): string {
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
export async function queryJson<T>(sql: string): Promise<T> {
  const [row] = JSON.parse(await execute(sql)) as { result: string }[];
  if (!row) throw new Error('La consulta no devolvió filas.');
  return JSON.parse(row.result) as T;
}

/** Cuántas usuarias y cuántos perfiles hay con ese correo. */
export function countAccounts(form: { email: string }) {
  const email = text(form.email.toLowerCase());
  return queryJson<{ users: number; emails: number }>(`
    select json_build_object(
      'users', (select count(*) from auth.users where lower(email) = ${email}),
      'emails', (select count(*) from public.profile_contacts where lower(email) = ${email})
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
  consents: number;
}

// `recent`: la fecha es la del servidor, a menos de un minuto de ahora.
const recent = (column: string) => `abs(extract(epoch from now() - ${column})) < 60 as recent`;

/** Lo que la base guarda de una cuenta. `consents`: cuántos consentimientos tiene anotados. */
export function readAccount(accountId: string): Promise<StoredAccount> {
  const id = text(accountId);
  return queryJson<StoredAccount>(`
    select json_build_object(
      'roles', (select coalesce(json_agg(role), '[]') from public.user_roles where user_id = ${id}),
      'profile', (select row_to_json(p) from (
        select status, first_names, last_names, locale, email_verified_at, phone, email
        from public.profiles join public.profile_contacts on profile_id = id
        where user_id = ${id}) p),
      'acceptances', (select coalesce(json_agg(a), '[]') from (
        select document, version, locale, device, age_declaration, accepted_at,
          ${recent('accepted_at')}
        from public.legal_acceptances where user_id = ${id}
        order by document, accepted_at, id) a),
      'consents', (select count(*) from public.consents where user_id = ${id})
    )::text as result`);
}

/** Cambia el rol de una cuenta, o se lo quita con `null`. Falla si la cuenta no tenía rol. */
export async function setRole(accountId: string, role: string | null): Promise<void> {
  const change =
    role === null
      ? 'delete from public.user_roles'
      : `update public.user_roles set role = ${text(role)}`;
  await queryJson(`
    with changed as (${change} where user_id = ${text(accountId)} returning user_id)
    select '1' as result from changed`);
}

/** Cuántos comandos quedaron anotados con esas llaves de idempotencia. */
export function countCommands(keys: string[]): Promise<number> {
  return queryJson<number>(`
    select count(*)::text as result from private.command_idempotency
    where key in (${keys.map(text).join()})`);
}

/** Cuántos códigos de verificación hay por enviar a ese correo. */
export function countVerificationRequests(email: string): Promise<number> {
  return queryJson<number>(`
    select count(*)::text as result from public.outbox
    where event = 'email_verification_requested' and payload->>'email' = ${text(email)}`);
}

/**
 * Solicitudes que anotaron esa acción sobre la cuenta (si no se indica, su registro), y filas de toda
 * la auditoría que contienen un texto.
 */
export function readAudit(accountId: string, needle: string, action = 'account_registered') {
  return queryJson<{ requests: string[]; leaks: number }>(`
    select json_build_object(
      'requests', (select coalesce(json_agg(request_id), '[]') from public.audit_log
        where action = ${text(action)} and entity_id::text = ${text(accountId)}),
      'leaks', (select count(*) from public.audit_log a
        where position(${text(needle)} in a::text) > 0)
    )::text as result`);
}

/**
 * Deja el último código de una cuenta como enviado `seconds` antes de `at`. A los demás y a los
 * vencimientos les resta lo mismo. Falla si la cuenta no tiene códigos.
 */
export async function setCodeAge(accountId: string, seconds: number, at = new Date()) {
  const owner = `where user_id = ${text(accountId)}`;
  const sentAt = text(new Date(at.getTime() - seconds * 1000).toISOString());
  await queryJson(`
    with latest as (
      select max(created_at) - ${sentAt}::timestamptz as shift from private.email_codes ${owner}
    ), changed as (
      update private.email_codes
      set created_at = created_at - shift, expires_at = expires_at - shift
      from latest ${owner} returning user_id
    )
    select '1' as result from changed`);
}

/** Cuántos avisos, de cualquier evento, hay para ese correo. */
export function countOutbox(email: string): Promise<number> {
  return queryJson<number>(`
    select count(*)::text as result from public.outbox where payload->>'email' = ${text(email)}`);
}

/**
 * Si el servidor local de funciones perdió hace poco un aviso de la base, reintenta los correos
 * pendientes de esa dirección con el barrido real, sin esperar sus 5 minutos. Con cualquier otra
 * falla no hace nada: la prueba tiene que verla.
 */
export async function retryLostMail(email: string): Promise<void> {
  const { pending } = await queryJson<{ pending: number }>(`
    with changed as (
      update public.outbox set last_attempt_at = now() - interval '1 day'
      where payload->>'email' = ${text(email)} and sent_at is null and discard_reason is null
        and attempts = 1 and exists (
          select from net._http_response where created > now() - interval '1 minute' and (
            (status_code = 500 and content like ${text(`%${LOST_REQUEST}%`)})
            or (status_code = 503 and coalesce(content, '') = '')))
      returning id
    )
    select json_build_object('pending', count(*))::text as result from changed`);
  if (pending > 0) await execute('select private.sweep_outbox()');
}

/**
 * Deja el último intento de esos contadores como hecho `seconds` antes de `at`. A los demás les resta
 * lo mismo. No toca otros contadores. Falla si no hay ningún intento.
 */
export async function setHitsAge(buckets: string[], seconds: number, at = new Date()) {
  const hits = `where bucket in (${buckets.map(text).join()})`;
  const lastAt = text(new Date(at.getTime() - seconds * 1000).toISOString());
  await queryJson(`
    with latest as (
      select max(created_at) - ${lastAt}::timestamptz as shift from private.rate_limit_hits ${hits}
    ), changed as (
      update private.rate_limit_hits set created_at = created_at - shift from latest ${hits}
      returning bucket
    )
    select '1' as result from changed`);
}

/** Fallos seguidos al iniciar sesión que guarda ese contador. Sin fila, 0. */
export function readSignInFailures(bucket: string): Promise<number> {
  return queryJson<number>(`
    select coalesce(sum(failures), 0)::text as result
    from private.sign_in_failures where bucket = ${text(bucket)}`);
}

/** Pone el celular de una cuenta. El de una clienta no se puede repetir. */
export async function setPhone(accountId: string, phone: string): Promise<void> {
  await queryJson(`
    with changed as (
      update public.profile_contacts c set phone = ${text(phone)} from public.profiles p
      where p.id = c.profile_id and p.user_id = ${text(accountId)} returning c.profile_id
    )
    select '1' as result from changed`);
}

/** Deja una cuenta como creada con Google: sin contraseña y con esa única identidad. */
export async function makeGoogleOnly({ accountId, email }: { accountId: string; email: string }) {
  const sub = text(randomUUID());
  await queryJson(`
    with removed as (
      delete from auth.identities where user_id = ${text(accountId)} returning user_id
    ), added as (
      insert into auth.identities (
        provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
      )
      select ${sub}, user_id,
        jsonb_build_object('sub', ${sub}, 'email', ${text(email)}, 'email_verified', true),
        'google', now(), now(), now()
      from removed returning user_id
    ), changed as (
      update auth.users u set encrypted_password = null, raw_app_meta_data =
        raw_app_meta_data || '{"provider": "google", "providers": ["google"]}'
      from added where u.id = added.user_id returning u.id
    )
    select '1' as result from changed`);
}

/** Identidades de Google vinculadas a una cuenta. */
export function readGoogleIdentities(accountId: string): Promise<string[]> {
  return queryJson<string[]>(`
    select coalesce(json_agg(provider_id), '[]')::text as result
    from auth.identities where provider = 'google' and user_id = ${text(accountId)}`);
}

/**
 * Lo que Supabase Auth guarda de una usuaria: si confirmó su correo, los datos que dejó cada proveedor
 * (`metadata`) y su fila completa como texto.
 */
export function readAuthUser(accountId: string) {
  return queryJson<{ confirmed: boolean; metadata: Record<string, unknown>[]; row: string }>(`
    select json_build_object(
      'confirmed', email_confirmed_at is not null,
      'metadata', (select json_agg(identity_data) from auth.identities where user_id = u.id)::jsonb
        || raw_user_meta_data,
      'row', u::text
    )::text as result from auth.users u where id = ${text(accountId)}`);
}

/** Último inicio de sesión de una cuenta y cuántas sesiones tiene. */
export function readSignIns(accountId: string) {
  const id = text(accountId);
  return queryJson<{ last_sign_in_at: string; sessions: number }>(`
    select json_build_object(
      'last_sign_in_at', last_sign_in_at,
      'sessions', (select count(*) from auth.sessions where user_id = ${id})
    )::text as result from auth.users where id = ${id}`);
}

/**
 * Simula que pasaron esos segundos desde los últimos fallos al iniciar sesión. Cambia todas las
 * filas, porque guardan una huella y no el correo. Es seguro: solo HU-CUE-003 comprueba las esperas, y
 * sus pruebas corren una por una. Falla si no hay ninguna fila.
 */
export async function ageSignInFailures(seconds: number): Promise<void> {
  await queryJson(`
    with changed as (
      update private.sign_in_failures
      set last_failed_at = last_failed_at - make_interval(secs => ${String(seconds)}) returning 1
    )
    select '1' as result from changed`);
}

/**
 * Lo que la auditoría anotó al verificar el correo de una cuenta. `content` va sin fechas ni
 * identificadores: ahí pueden salir 6 dígitos por azar.
 */
export function readVerificationAudit(accountId: string) {
  return queryJson<{ request_id: string; content: Record<string, unknown> }[]>(`
    select coalesce(json_agg(json_build_object(
      'request_id', request_id,
      'content', to_jsonb(a) - array[
        'id', 'occurred_at', 'received_at', 'actor_id', 'entity_id', 'request_id']
    )), '[]')::text as result
    from public.audit_log a
    where action = 'email_verified' and entity_id = ${text(accountId)}`);
}

/** Lo que la auditoría anotó en esas solicitudes, sin fechas ni identificadores. */
export function readAuditContent(requestIds: string[]): Promise<Record<string, unknown>[]> {
  return queryJson<Record<string, unknown>[]>(`
    select coalesce(json_agg(to_jsonb(a) - array[
      'id', 'occurred_at', 'received_at', 'actor_id', 'entity_id', 'request_id']), '[]')::text as result
    from public.audit_log a where request_id in (${requestIds.map(text).join()})`);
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
 * Mientras corre `action`, la base rechaza guardar (o el cambio que diga `event`) una fila de la tabla
 * que cumpla la condición. Las demás siguen igual: al borrar no hay `new`, y devolver null cancelaría
 * el borrado.
 * `action` recibe el texto de la excepción. Al terminar, pase lo que pase, la base queda como estaba.
 */
export async function whileTableRejects<T>(
  table: string,
  condition: string,
  action: (exceptionText: string) => Promise<T>,
  security: 'invoker' | 'definer' = 'invoker',
  event: 'insert or update' | 'delete' = 'insert or update',
): Promise<T> {
  const name = `acceptance_reject_${randomUUID().replaceAll('-', '')}`;
  try {
    await execute(`
      create function public.${name}() returns trigger language plpgsql
      security ${security} set search_path = '' as $fn$
      begin if ${condition} then raise exception '${name}'; end if;
        return coalesce(new, old);
      end $fn$`);
    await execute(`
      create trigger ${name} before ${event} on ${table}
      for each row execute function public.${name}()`);
    return await action(name);
  } finally {
    await execute(`drop function if exists public.${name}() cascade`);
  }
}

export type WhileFails = <T>(
  account: string,
  action: (exceptionText: string) => Promise<T>,
) => Promise<T>;

/** Mientras corre `action`, la base rechaza guardar una aceptación de esa cuenta. */
export const whileAcceptanceFails: WhileFails = (accountId, action) =>
  whileTableRejects('public.legal_acceptances', `new.user_id = ${text(accountId)}`, action);

const CONTACTS = 'public.profile_contacts';

/** Mientras corre `action`, la base rechaza guardar el contacto con ese correo. */
export const whileContactFails: WhileFails = (email, action) =>
  whileTableRejects(CONTACTS, `new.email = ${text(email)}`, action);

/** Mientras corre `action`, la base rechaza marcar ese correo como verificado. */
export const whileVerificationFails: WhileFails = (email, action) => {
  const condition = `new.email = ${text(email)} and new.email_verified_at is not null`;
  return whileTableRejects(CONTACTS, condition, action);
};

/** Mientras corre `action`, la base rechaza guardar el rol de la usuaria con ese correo. */
export const whileRoleFails: WhileFails = (email, action) => {
  const condition = `exists (
    select from auth.users u where u.id = new.user_id and lower(u.email) = ${text(email)})`;
  // `definer`: quien guarda el rol no puede leer auth.users, y las demás cuentas no deben fallar.
  return whileTableRejects('public.user_roles', condition, action, 'definer');
};

/** Mientras corre `action`, Supabase Auth responde 500 al iniciar sesión, solo en esa cuenta. */
export const whileSignInFails: WhileFails = (accountId, action) =>
  whileTableRejects('auth.sessions', `new.user_id = ${text(accountId)}`, action);

/** Mientras corre `action`, Supabase Auth responde 500 al cambiar esa cuenta, también al entrar. */
export const whileAccountChangeFails: WhileFails = (accountId, action) =>
  whileTableRejects('auth.users', `new.id = ${text(accountId)}`, action);

export interface LegalVersion {
  document: 'terms' | 'privacy';
  version: string;
  effective_at: string;
  /** Una frase por cambio, en cada idioma. */
  summary: Record<'es' | 'en' | 'pt', string[]>;
}

/** Publica una versión, que pasa a ser la vigente de su documento. */
export async function publishLegalVersion(legalVersion: LegalVersion): Promise<void> {
  const { document, version, effective_at, summary } = legalVersion;
  const sha256 = createHash('sha256').update(`${document} ${version}`).digest('hex');
  const values = [document, version, effective_at, sha256, JSON.stringify(summary)];
  await execute(`
    insert into public.legal_versions (document, version, effective_at, text_sha256, summary)
    values (${values.map(text).join()})`);
}

/**
 * Deja solo la versión "3.0.0" de los dos documentos. Va en un solo bloque: si algo falla, el trigger
 * que impide borrar no queda apagado.
 */
export async function resetLegalVersions(): Promise<void> {
  await execute(`
    do $$ begin
      alter table public.legal_versions disable trigger legal_versions_immutable;
      delete from public.legal_versions where version <> '3.0.0';
      alter table public.legal_versions enable always trigger legal_versions_immutable;
    end $$`);
}
