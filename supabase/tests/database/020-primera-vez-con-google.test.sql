-- Primera vez con Google: qué borra el reinicio, qué queda, hasta cuándo sigue el aviso y las
-- consultas del paso. La aceptación inmutable, para cualquier rol, está en 011.
-- cspell:ignore aclexplode proacl proowner lpad webauthn confrelid conrelid contype setof attname attrelid attnum confdeltype gmail
begin;
select plan(56);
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

-- 7. Variante del correo de quien ya entró con Google y no terminó el paso. Cada caso tiene su dueña
-- (d) y otra cuenta (e) con una variante de su Gmail; todas menos la primera tienen algo que la protege.
create temporary table variants (
  n text, title text, role text default 'client', status text default 'active', is_sso boolean default false,
  has_user boolean default true, is_verified boolean default false, is_banned boolean default false,
  is_deleted boolean default false, auth_email text,
  -- Solo si la dueña tiene en Auth otro correo que el de Google, o ya tiene perfil
  owner_auth_email text, owner_contact_email text
);
insert into variants (n, title) values ('1', 'sin verificar');
insert into variants (n, title, is_verified) values ('2', 'verificada', true);
insert into variants (n, title, role) values ('3', 'de una empleada', 'employee'), ('4', 'de una admin', 'admin');
insert into variants (n, title, is_banned) values ('5', 'suspendida', true);
insert into variants (n, title, is_deleted) values ('6', 'borrada', true);
insert into variants (n, title, is_sso) values ('7', 'de inicio único', true);
insert into variants (n, title, status) values ('8', 'sin activar', 'pending_activation');
insert into variants (n, title, status, has_user) values ('9', 'sin usuaria', 'pending_activation', false);
insert into variants (n, title, auth_email) values ('a', 'con otro correo en Auth', 'else@example.test');
insert into variants (n, title, owner_auth_email)
  values ('b', 'si la dueña cambió el correo de su Google sin terminar el paso', 'old-b@example.test');
-- Su correo de Auth ya es el nuevo: a la otra cuenta solo la protege que la dueña tenga perfil.
insert into variants (n, title, owner_contact_email)
  values ('c', 'si la dueña con perfil cambió el correo de su Google', 'old-c@example.test');

insert into auth.users (id, email, raw_app_meta_data)
  select pg_temp.uid('d0' || n), coalesce(owner_auth_email, 'lia.' || n || '@gmail.com'), '{"provider": "google"}'
  from variants;
insert into auth.identities (provider_id, user_id, identity_data, provider)
  select 'g-d' || n, pg_temp.uid('d0' || n), jsonb_build_object('email', 'lia.' || n || '@gmail.com'), 'google'
  from variants;
insert into public.profiles (id, user_id, status, first_names, last_names, locale)
  select pg_temp.uid('fd0' || n), pg_temp.uid('d0' || n), 'active', 'Lía', 'Vega', 'es'
  from variants where owner_contact_email is not null;
insert into public.profile_contacts (profile_id, email, email_normalized, email_verified_at)
  select pg_temp.uid('fd0' || n), owner_contact_email, owner_contact_email, now()
  from variants where owner_contact_email is not null;
insert into auth.users (id, email, encrypted_password, is_sso_user, banned_until, deleted_at, raw_app_meta_data)
  select pg_temp.uid('e0' || n), coalesce(auth_email, 'l.ia' || n || '@gmail.com'), 'x', is_sso,
    case when is_banned then now() + interval '1 day' end, case when is_deleted then now() end,
    '{"provider": "email", "origin": "api"}' from variants where has_user;
insert into public.user_roles (user_id, role) select pg_temp.uid('e0' || n), role from variants where has_user;
insert into public.profiles (id, user_id, status, first_names, last_names, locale)
  select pg_temp.uid('fe0' || n), case when has_user then pg_temp.uid('e0' || n) end, status, 'Otra', 'Persona', 'es'
  from variants;
insert into public.profile_contacts (profile_id, email, email_normalized, email_verified_at)
  select pg_temp.uid('fe0' || n), 'l.ia' || n || '@gmail.com', 'lia' || n || '@gmail.com',
    case when is_verified then now() end from variants;
insert into public.consents (user_id, type, granted)
  select pg_temp.uid('e0' || n), 'photos', true from variants where has_user;
insert into public.legal_acceptances (user_id, document, version, locale, device, age_declaration)
  select pg_temp.uid('e0' || n), 'terms', '3.0.0', 'es', '{"type": "mobile"}', 'adult' from variants where has_user;
insert into public.audit_log (actor_type, actor_id, action, entity_type, entity_id)
  select 'client', pg_temp.uid('e0' || n), 'account_registered', 'account', pg_temp.uid('e0' || n)::text
  from variants where has_user;
insert into auth.sessions (id, user_id) select pg_temp.uid('ce0' || n), pg_temp.uid('e0' || n) from variants where has_user;
insert into auth.flow_state (id, user_id, provider_type, authentication_method)
  values (pg_temp.uid('7e01'), pg_temp.uid('e01'), 'google', 'oauth');

-- Las dos cuentas de cada caso. El perfil va aparte: una no tiene usuaria.
create temporary view variant_accounts as
  select n, pg_temp.snapshot(pg_temp.uid('d0' || n)) as owner, pg_temp.snapshot(pg_temp.uid('e0' || n)) as other,
    (select to_jsonb(p) || to_jsonb(c) from public.profiles p join public.profile_contacts c on c.profile_id = p.id
      where p.id = pg_temp.uid('fe0' || n)) as other_profile
  from variants;
create temporary table variants_before as select * from variant_accounts;
create temporary table variants_history as select pg_temp.legal_history() as everything;
create function pg_temp.link_variant(n text) returns table (id uuid, email text, state text, has_profile boolean)
language sql as $$
  select * from private.link_google_account('g-d' || n, 'lia.' || n || '@gmail.com', 'lia' || n || '@gmail.com')
$$;
grant execute on function pg_temp.link_variant to public;
grant select on variants to api_writer;

set local role api_writer;
select results_eq($$ select * from pg_temp.link_variant('1') $$,
  $$ values (pg_temp.uid('e01'), 'lia.1@gmail.com', 'restarted', false) $$,
  'HU-CUE-020 · Variante sin verificar: se reinicia, con el id de la otra cuenta y el correo de la dueña');
select results_eq(format('select * from pg_temp.link_variant(%L)', n),
  format('values (pg_temp.uid(%L), %L, %L, %L::boolean)', 'd0' || n,
    coalesce(owner_contact_email, owner_auth_email, 'lia.' || n || '@gmail.com'), 'linked',
    owner_contact_email is not null),
  'HU-CUE-020 · la dueña entra a su cuenta y no se reinicia una variante ' || title)
from variants where n <> '1';
reset role;
select is_empty($$ select pg_temp.tables_with(pg_temp.uid('e01')) $$,
  'HU-CUE-020 · Variante sin verificar: no queda ninguna fila en las tablas que apuntan a la otra cuenta');
select results_eq($$ select b.owner = a.owner, a.other_profile from variant_accounts a join variants_before b using (n) where n = '1' $$,
  $$ values (true, null::jsonb) $$,
  'HU-CUE-020 · Variante sin verificar: se borra el contacto de la otra cuenta y la de la dueña queda igual');
select is_empty($$ select n from variant_accounts a join variants_before b using (n) where n <> '1' and a is distinct from b $$,
  'HU-CUE-020 · las demás cuentas quedan sin ningún cambio');
select ok(pg_temp.legal_history() = (select everything from variants_history),
  'HU-CUE-020 · Variante sin verificar: las aceptaciones y la auditoría siguen iguales');
select set_eq($$ select * from permits where google_sub in ('g-d1', 'g-d2') $$, $$ values
  ('g-d1', pg_temp.uid('d01'), true, true), ('g-d2', pg_temp.uid('d02'), false, true) $$,
  'HU-CUE-020 · Variante sin verificar: el permiso es para la cuenta de la dueña, con el aviso pendiente');
select is(public.custom_access_token_hook(jsonb_build_object('user_id', pg_temp.uid('d01'),
    'authentication_method', 'oauth', 'claims', '{}'::jsonb)) -> 'claims', '{"user_role": "client"}'::jsonb,
  'HU-CUE-020 · Variante sin verificar: la dueña entra con ese permiso');
select private.finish_google_sign_in('g-d1');
set local role api_writer;
select results_eq($$ select id, state from pg_temp.link_variant('1') $$, $$ values (pg_temp.uid('d01'), 'claimed') $$,
  'HU-CUE-020 · Variante sin verificar: el aviso sigue hasta terminar el paso');
reset role;
insert into public.profiles (id, user_id, status, first_names, last_names, locale)
  values (pg_temp.uid('fd01'), pg_temp.uid('d01'), 'active', 'Lía', 'Vega', 'es');
insert into public.profile_contacts (profile_id, email, email_normalized, email_verified_at)
  values (pg_temp.uid('fd01'), 'lia.1@gmail.com', 'lia1@gmail.com', now());
set local role api_writer;
select results_eq($$ select id, state from pg_temp.link_variant('1') $$, $$ values (pg_temp.uid('d01'), 'linked') $$,
  'HU-CUE-020 · Variante sin verificar: con perfil, el aviso se apaga');
reset role;

-- 8. El reinicio borra en silencio lo que cae en cascada. Una tabla nueva con datos de la clienta tiene
-- que impedirlo (ADR-0081, punto 5): si esta lista cambia, se decide a propósito.
select set_eq($$
  select k.conrelid::regclass::text, k.confrelid::regclass::text from pg_constraint k
  where k.contype = 'f' and k.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass,
      'public.profile_contacts'::regclass, 'public.user_roles'::regclass, 'public.consents'::regclass)
    and k.connamespace in ('public'::regnamespace, 'private'::regnamespace)
    and k.confdeltype in ('c', 'n', 'd')
$$, $$ values
  ('user_roles', 'auth.users'), ('profile_contacts', 'profiles'), ('private.command_idempotency', 'auth.users'),
  ('private.email_codes', 'auth.users'), ('private.google_sign_ins', 'auth.users')
$$, 'HU-CUE-020 · Cuenta con otros datos: solo estas tablas se borran con la cuenta');

-- 9. Permisos: la lista completa, así uno de más también falla
select set_eq(format($$
  select coalesce(r.rolname::text, 'PUBLIC')
  from pg_proc p cross join aclexplode(p.proacl) a left join pg_roles r on r.oid = a.grantee
  where p.oid = %L::regprocedure and a.grantee <> p.proowner
$$, f), array['api_writer'], 'HU-CUE-020 · solo api_writer ejecuta ' || f)
from unnest(array['private.google_registrant_email()', 'private.is_client_phone_taken(text)']) f;

select * from finish();
rollback;
