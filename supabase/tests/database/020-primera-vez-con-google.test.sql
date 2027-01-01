-- Primera vez con Google: qué borra el reinicio, qué queda, hasta cuándo sigue el aviso y las
-- consultas del paso. La aceptación inmutable, para cualquier rol, está en 011.
-- cspell:ignore aclexplode proacl proowner lpad webauthn confrelid conrelid contype setof attname attrelid attnum
begin;
select plan(35);
-- postgres no es superusuario: necesita ser miembro para tomar el rol (se deshace con el rollback).
grant api_writer to postgres;
-- Las filas que dejó el uso local no cuentan (se deshace con el rollback).
delete from private.google_sign_ins;

create function pg_temp.uid(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(suffix, 12, '0'))::uuid
$$;
grant execute on function pg_temp.uid to public;

-- Todas están sin verificar: se reiniciarían si ninguna otra regla lo impidiera.
create temporary table people (suffix text, email text, role text, phone text);
insert into people values
  ('a1', 'ana@example.test', 'client', '+59171111111'),
  ('a2', 'bea@example.test', 'client', '+59172222222'),
  ('a3', 'carla@example.test', 'client', '+59173333333'),
  ('b1', 'eva@example.test', 'employee', '+59174444444'),
  ('b2', 'adela@example.test', 'admin', '+59175555555'),
  ('b3', 'banned@example.test', 'client', '+59176666666');
insert into auth.users (id, email, encrypted_password, banned_until, raw_app_meta_data)
  select pg_temp.uid(suffix), email, 'x', case when suffix = 'b3' then now() + interval '1 day' end,
    '{"provider": "email", "origin": "api"}' from people;
insert into public.user_roles (user_id, role) select pg_temp.uid(suffix), role from people;
insert into public.profiles (id, user_id, status, first_names, last_names, locale)
  select pg_temp.uid('f' || suffix), pg_temp.uid(suffix), 'active', 'Otra', 'Persona', 'es' from people;
insert into public.profile_contacts (profile_id, phone, email, email_normalized)
  select pg_temp.uid('f' || suffix), phone, email, email from people;
insert into public.consents (user_id, type, granted)
  select pg_temp.uid(suffix), 'photos', true from people;
insert into public.legal_acceptances (user_id, document, version, locale, device, age_declaration)
  select pg_temp.uid(suffix), document, '3.0.0', 'es', '{"type": "mobile"}', 'adult'
  from people, unnest(array['terms', 'privacy']) document;
insert into public.audit_log (actor_type, actor_id, action, entity_type, entity_id)
  select 'client', pg_temp.uid(suffix), 'account_registered', 'account', pg_temp.uid(suffix)::text
  from people;
insert into auth.identities (provider_id, user_id, identity_data, provider)
  select pg_temp.uid(suffix)::text, pg_temp.uid(suffix), jsonb_build_object('email', email), 'email'
  from people;
insert into auth.sessions (id, user_id)
  select pg_temp.uid('e' || suffix), pg_temp.uid(suffix) from people;

-- a1 tiene además una fila en cada tabla que puede apuntar a una cuenta.
insert into auth.refresh_tokens (token, user_id, session_id)
  values ('token-a1', pg_temp.uid('a1')::text, pg_temp.uid('ea1'));
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
  values (pg_temp.uid('da1'), pg_temp.uid('a1'), 'totp', 'verified', now(), now());
insert into auth.mfa_recovery_code_sets (id, user_id, mfa_factor_id)
  values (pg_temp.uid('8a1'), pg_temp.uid('a1'), pg_temp.uid('da1'));
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to)
  values (pg_temp.uid('9a1'), pg_temp.uid('a1'), 'recovery_token', 'a1', 'ana@example.test');
insert into auth.webauthn_credentials (user_id, credential_id, public_key)
  values (pg_temp.uid('a1'), 'a1', 'x');
insert into auth.webauthn_challenges (user_id, challenge_type, session_data, expires_at)
  values (pg_temp.uid('a1'), 'registration', '{}', now());
insert into auth.flow_state (id, user_id, provider_type, authentication_method)
  values (pg_temp.uid('7a1'), pg_temp.uid('a1'), 'google', 'oauth');
insert into private.command_idempotency (user_id, command, key, request_hash)
  values (pg_temp.uid('a1'), 'probe', pg_temp.uid('6a1'), 'x');
insert into private.email_codes (user_id, kind, id, code_hash)
  values (pg_temp.uid('a1'), 'email_verification', pg_temp.uid('5a1'), decode(repeat('00', 32), 'hex'));
insert into private.google_sign_ins values ('g-other-a1', pg_temp.uid('a1'), false, now());

-- Tablas con alguna fila de la cuenta: todas las que la apuntan, y las dos de Auth sin llave foránea.
create function pg_temp.tables_with(account_id uuid) returns setof text language plpgsql as $$
declare
  reference record;
  has_rows boolean;
begin
  for reference in
    select k.conrelid::regclass::text as name, a.attname as key
    from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
    where k.contype = 'f' and k.confrelid = 'auth.users'::regclass
    union values ('auth.flow_state', 'user_id'), ('auth.refresh_tokens', 'user_id')
  loop
    execute format('select exists (select from %s where %I::text = $1::text)', reference.name, reference.key)
      into has_rows using account_id;
    if has_rows then return next reference.name; end if;
  end loop;
end;
$$;

-- Todo lo que el reinicio puede borrar de una cuenta
create function pg_temp.snapshot(account_id uuid) returns jsonb language sql as $$
  select jsonb_build_object(
    'user', (select to_jsonb(u) from auth.users u where u.id = account_id),
    'role', (select to_jsonb(r) from public.user_roles r where r.user_id = account_id),
    'profile', (select to_jsonb(p) from public.profiles p where p.user_id = account_id),
    'contact', (select to_jsonb(c) from public.profile_contacts c
      join public.profiles p on p.id = c.profile_id where p.user_id = account_id),
    'consents', (select jsonb_agg(to_jsonb(c) order by c.id) from public.consents c where c.user_id = account_id),
    'identities', (select jsonb_agg(to_jsonb(i) order by i.id) from auth.identities i where i.user_id = account_id),
    'sessions', (select jsonb_agg(to_jsonb(s) order by s.id) from auth.sessions s where s.user_id = account_id))
$$;
create function pg_temp.legal_history() returns jsonb language sql as $$
  select jsonb_build_object(
    'acceptances', (select jsonb_agg(to_jsonb(a) order by a.id) from public.legal_acceptances a),
    'audit', (select jsonb_agg(to_jsonb(l) order by l.id) from public.audit_log l))
$$;
create temporary table before as
  select suffix, pg_temp.snapshot(pg_temp.uid(suffix)) as account from people;
create temporary table history as select pg_temp.legal_history() as everything;

-- 1. El reinicio
select set_eq($$ select pg_temp.tables_with(pg_temp.uid('a1')) $$, array[
  'user_roles', 'profiles', 'consents', 'private.command_idempotency', 'private.email_codes',
  'private.google_sign_ins', 'auth.identities', 'auth.sessions', 'auth.refresh_tokens',
  'auth.mfa_factors', 'auth.mfa_recovery_code_sets', 'auth.one_time_tokens',
  'auth.webauthn_credentials', 'auth.webauthn_challenges', 'auth.flow_state'],
  'HU-CUE-020 · antes del reinicio, la cuenta tiene filas en todas estas tablas');
set local role api_writer;
select is(private.is_client_phone_taken('+59171111111'), true,
  'HU-CUE-020 · el celular de otra clienta está tomado');
select results_eq(
  $$ select id, email, state, has_profile from private.link_google_account('g-a1', 'Ana@example.test', 'ana@example.test') $$,
  $$ values (pg_temp.uid('a1'), 'ana@example.test', 'restarted', false) $$,
  'HU-CUE-020 · una cuenta sin verificar se reinicia y devuelve su id anterior');
select is(private.is_client_phone_taken('+59171111111'), false,
  'HU-CUE-020 · al reiniciarla, su celular queda libre');
reset role;
select is_empty($$ select 1 from auth.users where id = pg_temp.uid('a1') $$,
  'HU-CUE-020 · al reiniciarla, la cuenta anterior ya no existe');
select is_empty($$ select pg_temp.tables_with(pg_temp.uid('a1')) $$,
  'HU-CUE-020 · al reiniciarla no queda ninguna fila en las tablas que la apuntan');
select is_empty($$ select 1 from public.profile_contacts where profile_id = pg_temp.uid('fa1') $$,
  'HU-CUE-020 · al reiniciarla no queda su contacto');
select ok(pg_temp.legal_history() = (select everything from history),
  'HU-CUE-020 · las aceptaciones y la auditoría anteriores siguen iguales');

-- 2. El aviso sigue hasta que haya perfil
create temporary view permits as select google_sub, account_id, claim_pending,
  authorized_at > now() - interval '1 minute' as allowed from private.google_sign_ins;
create function pg_temp.link_ana() returns table (id uuid, state text, has_profile boolean)
language sql as $$
  select id, state, has_profile
  from private.link_google_account('g-a1', 'ana@example.test', 'ana@example.test')
$$;
grant execute on function pg_temp.link_ana to public;
set local role api_writer;
select results_eq('select * from pg_temp.link_ana()', $$ values (null::uuid, 'claimed', false) $$,
  'HU-CUE-020 · Reinicio interrumpido: si Auth no creó la cuenta, el aviso sigue');
reset role;
select set_eq('select * from permits', $$ values ('g-a1', null::uuid, true, true) $$,
  'HU-CUE-020 · Reinicio interrumpido: el permiso para crear la cuenta se da otra vez');

insert into auth.users (id, email, raw_app_meta_data)
  values (pg_temp.uid('1a1'), 'ana@example.test', '{"provider": "google"}');
insert into auth.identities (provider_id, user_id, identity_data, provider)
  values ('g-a1', pg_temp.uid('1a1'), '{"email": "ana@example.test"}', 'google');
select is(public.custom_access_token_hook(jsonb_build_object('user_id', pg_temp.uid('1a1'),
    'authentication_method', 'oauth', 'claims', '{}'::jsonb)),
  jsonb_build_object('user_id', pg_temp.uid('1a1'), 'authentication_method', 'oauth',
    'claims', '{"user_role": "client"}'::jsonb),
  'HU-CUE-020 · la cuenta nueva entra con ese permiso, como clienta');
set local role api_writer;
select results_eq('select * from pg_temp.link_ana()', $$ values (pg_temp.uid('1a1'), 'claimed', false) $$,
  'HU-CUE-020 · el aviso sigue con la cuenta nueva, aunque la API no haya entregado la sesión');
select private.finish_google_sign_in('g-a1');
select results_eq('select * from pg_temp.link_ana()', $$ values (pg_temp.uid('1a1'), 'claimed', false) $$,
  'HU-CUE-020 · el aviso sigue hasta terminar el paso');
reset role;
insert into public.profiles (id, user_id, status, first_names, last_names, locale)
  values (pg_temp.uid('f1a1'), pg_temp.uid('1a1'), 'active', 'Ana', 'Pérez', 'es');
insert into public.profile_contacts (profile_id, email, email_normalized, email_verified_at)
  values (pg_temp.uid('f1a1'), 'ana@example.test', 'ana@example.test', now());
set local role api_writer;
select results_eq('select * from pg_temp.link_ana()', $$ values (pg_temp.uid('1a1'), 'linked', true) $$,
  'HU-CUE-020 · con perfil, el aviso se apaga');
reset role;
select set_eq('select * from permits', $$ values ('g-a1', pg_temp.uid('1a1'), false, true) $$,
  'HU-CUE-020 · con perfil, el permiso queda sin aviso pendiente');

-- 3. Cuenta con otros datos
create table public.probe_rows (user_id uuid references auth.users (id));
insert into public.probe_rows values (pg_temp.uid('a2'));
set local role api_writer;
select throws_ok(
  $$ select private.link_google_account('g-a2', 'bea@example.test', 'bea@example.test') $$,
  '23503', null, 'HU-CUE-020 · Cuenta con otros datos: la base rechaza el reinicio');
reset role;
select ok(pg_temp.snapshot(pg_temp.uid('a2')) = (select account from before where suffix = 'a2'),
  'HU-CUE-020 · Cuenta con otros datos: la cuenta queda como estaba');
delete from public.probe_rows;
set local role api_writer;
select results_eq(
  $$ select state from private.link_google_account('g-a2', 'bea@example.test', 'bea@example.test') $$,
  $$ values ('restarted') $$, 'HU-CUE-020 · sin esos datos, la misma cuenta sí se reinicia');
reset role;

-- 4. Las que no se reinician. a3: otra usuaria tiene una identidad con su correo.
insert into auth.users (id, email, raw_app_meta_data)
  values (pg_temp.uid('c1'), 'other@example.test', '{"provider": "google"}');
insert into auth.identities (provider_id, user_id, identity_data, provider)
  values ('g-c1', pg_temp.uid('c1'), '{"email": "carla@example.test"}', 'google');
set local role api_writer;
select results_eq(
  format('select state from private.link_google_account(%L, %L, %L)', 'g-' || suffix, email, email),
  $$ values ('blocked') $$, 'HU-CUE-020 · no se reinicia ' || title)
from (values
  ('b1', 'eva@example.test', 'una empleada'),
  ('b2', 'adela@example.test', 'una admin'),
  ('b3', 'banned@example.test', 'una cuenta suspendida'),
  ('a3', 'carla@example.test', 'una cuenta si otra usuaria tiene una identidad con su correo')
) c (suffix, email, title);
reset role;
select is_empty($$
  select suffix from before
  where suffix in ('a3', 'b1', 'b2', 'b3') and account <> pg_temp.snapshot(pg_temp.uid(suffix))
$$, 'HU-CUE-020 · Personal y cuentas suspendidas: no se borra nada');
select is_empty($$ select 1 from permits where google_sub in ('g-a3', 'g-b1', 'g-b2', 'g-b3') $$,
  'HU-CUE-020 · sin reinicio no hay permiso');
delete from auth.identities where provider_id = 'g-c1';
set local role api_writer;
select results_eq(
  $$ select state from private.link_google_account('g-a3', 'carla@example.test', 'carla@example.test') $$,
  $$ values ('restarted') $$, 'HU-CUE-020 · sin esa otra identidad, la misma cuenta sí se reinicia');

-- 5. Celular de otra clienta
select is(private.is_client_phone_taken(phone), taken, 'HU-CUE-020 · no está tomado ' || title)
from (values
  ('+59174444444', false, 'el celular de una empleada'),
  ('+59179999999', false, 'un celular que nadie usa'),
  (null, false, 'un celular sin escribir')
) c (phone, taken, title);
reset role;

-- 6. Correo de la persona de la sesión
insert into auth.users (id, email, raw_app_meta_data)
  values (pg_temp.uid('d1'), 'mail@example.test', '{"provider": "email"}');
insert into auth.identities (provider_id, user_id, identity_data, provider)
  values (pg_temp.uid('d1')::text, pg_temp.uid('d1'), '{"email": "mail@example.test"}', 'email');
insert into auth.identities (provider_id, user_id, identity_data, provider)
  values ('g-c1', pg_temp.uid('c1'), '{"email": "renamed@example.test"}', 'google');
create function pg_temp.email_of(account_id uuid) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', account_id)::text, true);
  return private.google_registrant_email();
end;
$$;
grant execute on function pg_temp.email_of to public;
set local role api_writer;
select is(pg_temp.email_of(account_id), email, 'HU-CUE-020 · el correo del paso: ' || title)
from (values
  (pg_temp.uid('1a1'), 'ana@example.test', 'el de su cuenta de Google'),
  (pg_temp.uid('d1'), null, 'ninguno si no entró con Google'),
  (pg_temp.uid('c1'), null, 'ninguno si su cuenta de Google tiene otro correo'),
  (pg_temp.uid('a1'), null, 'ninguno si su cuenta ya no existe'),
  (null, null, 'ninguno sin sesión')
) c (account_id, email, title);
reset role;

-- 7. Permisos: la lista completa, así uno de más también falla
select set_eq(format($$
  select coalesce(r.rolname::text, 'PUBLIC')
  from pg_proc p cross join aclexplode(p.proacl) a left join pg_roles r on r.oid = a.grantee
  where p.oid = %L::regprocedure and a.grantee <> p.proowner
$$, f), array['api_writer'], 'HU-CUE-020 · solo api_writer ejecuta ' || f)
from unnest(array['private.google_registrant_email()', 'private.is_client_phone_taken(text)']) f;

select * from finish();
rollback;
