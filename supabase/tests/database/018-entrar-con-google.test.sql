-- Continuar con Google: qué cuenta se vincula, cuál se toma, cuál no se toca y el rol de una nueva.
-- cspell:ignore aclexplode proacl proowner relacl relowner lpad reauthentication webauthn polrelid
begin;
select plan(85);
-- postgres no es superusuario: necesita ser miembro para tomar el rol (se deshace con el rollback).
grant api_writer to postgres;
-- Las filas que dejó el uso local no cuentan (se deshace con el rollback).
delete from private.google_sign_ins;

create function pg_temp.uid(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(suffix, 12, '0'))::uuid
$$;
grant execute on function pg_temp.uid to public;

-- Una fila por cuenta. `contact` y `normalized` son null si no tiene contacto; `status`, si no tiene
-- perfil; `sub`, si Google no está vinculado.
create temporary table people (
  suffix text, email text, password text, role text, status text,
  contact text, normalized text, verified boolean, sub text
);
insert into people values
  -- Se vinculan
  ('a1', 'ana.perez@gmail.com', 'x', 'client', 'active', 'ana.perez@gmail.com', 'anaperez@gmail.com', true, null),
  ('a3', 'linked@example.test', 'x', 'client', 'active', 'linked@example.test', 'linked@example.test', true, 'g-a3'),
  -- Se toman
  ('c1', 'lia.vega@gmail.com', 'x', 'client', 'active', 'lia.vega@gmail.com', 'liavega@gmail.com', false, 'g-other-c1'),
  ('c2', 'sub@example.test', 'x', 'client', 'active', 'sub@example.test', 'sub@example.test', false, 'g-c2'),
  ('c3', 'half@example.test', 'x', null, null, null, null, null, null),
  ('c4', 'half.google@example.test', null, 'client', null, null, null, null, 'g-other-c4'),
  ('c5', 'half.role@example.test', null, null, null, null, null, null, null),
  -- No se tocan
  ('b1', 'eva@example.test', 'x', 'employee', 'active', 'eva@example.test', 'eva@example.test', true, null),
  ('b2', 'adela@example.test', 'x', 'admin', 'active', 'adela@example.test', 'adela@example.test', true, 'g-b2'),
  ('b3', 'staff@example.test', 'x', 'employee', null, null, null, null, null),
  ('b4', 'pending@example.test', 'x', 'client', 'pending_activation', 'pending@example.test', 'pending@example.test', false, null),
  ('b5', 'sso@example.test', null, 'client', 'active', 'sso@example.test', 'sso@example.test', true, null),
  ('b6', 'before@example.test', 'x', 'client', 'active', 'after@example.test', 'after@example.test', true, null),
  ('b7', 'one@example.test', 'x', 'client', 'active', 'one@example.test', 'one@example.test', false, 'g-b7'),
  ('b8', 'norole@example.test', 'x', null, 'active', 'norole@example.test', 'norole@example.test', true, null),
  ('b9', 'nocontact@example.test', 'x', 'client', 'active', null, null, null, null),
  ('ba', 'moved@example.test', 'x', 'client', 'active', 'contact@example.test', 'contact@example.test', false, null),
  ('bb', 'banned@example.test', 'x', 'client', 'active', 'banned@example.test', 'banned@example.test', true, null),
  ('bc', 'deleted@example.test', 'x', 'client', 'active', 'deleted@example.test', 'deleted@example.test', true, null);

insert into auth.users (id, email, encrypted_password, is_sso_user, banned_until, deleted_at,
  raw_app_meta_data, email_change, email_change_token_new, email_change_token_current,
  email_change_confirm_status, email_change_sent_at)
select pg_temp.uid(suffix), email, password, suffix = 'b5',
  case when suffix = 'bb' then now() + interval '1 day' end,
  case when suffix = 'bc' then now() end, '{"provider": "email"}',
  'other.' || email, 'p3' || email, 'p4' || email, 1, now()
from people;
select is_empty('select 1 from public.user_roles r join people on r.user_id = pg_temp.uid(suffix)',
  'HU-CUE-005 · una cuenta que no nace con Google no recibe ningún rol');
insert into public.user_roles (user_id, role)
  select pg_temp.uid(suffix), role from people where role is not null;
insert into public.profiles (id, user_id, status, first_names, last_names, locale)
  select pg_temp.uid('f' || suffix), pg_temp.uid(suffix), status, 'Ana', 'Paz', 'es'
  from people where status is not null;
insert into public.profile_contacts (profile_id, email, email_normalized, email_verified_at)
  select pg_temp.uid('f' || suffix), contact, normalized, case when verified then now() end
  from people where contact is not null;
insert into auth.identities (provider_id, user_id, identity_data, provider)
  select pg_temp.uid(suffix)::text, pg_temp.uid(suffix), jsonb_build_object('email', email), 'email'
  from people
  union all
  -- El correo de Google de a3 cambió después de vincularla.
  select sub, pg_temp.uid(suffix),
    jsonb_build_object('email', case when suffix = 'a3' then 'renamed@example.test' else email end),
    'google'
  from people where sub is not null;
insert into auth.sessions (id, user_id)
  select pg_temp.uid('e' || suffix), pg_temp.uid(suffix) from people;
insert into auth.refresh_tokens (token, user_id, session_id)
  select 'token-' || suffix, pg_temp.uid(suffix)::text, pg_temp.uid('e' || suffix) from people;
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
  select pg_temp.uid('d' || suffix), pg_temp.uid(suffix), 'totp', 'verified', now(), now() from people;
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to)
  select pg_temp.uid('9' || suffix), pg_temp.uid(suffix), 'recovery_token', suffix, email from people;
insert into auth.mfa_recovery_code_sets (id, user_id, mfa_factor_id)
  select pg_temp.uid('8' || suffix), pg_temp.uid(suffix), pg_temp.uid('d' || suffix) from people;
insert into auth.webauthn_credentials (user_id, credential_id, public_key)
  select pg_temp.uid(suffix), suffix::bytea, 'x' from people;
insert into auth.webauthn_challenges (user_id, challenge_type, session_data, expires_at)
  select pg_temp.uid(suffix), 'registration', '{}', now() from people;
insert into auth.flow_state (id, user_id, provider_type, authentication_method)
  select pg_temp.uid('7' || suffix), pg_temp.uid(suffix), 'google', 'oauth' from people;
-- Un perfil sin activar todavía no tiene usuaria.
insert into public.profiles (id, status, first_names, last_names, locale)
  values (pg_temp.uid('fff'), 'pending_activation', 'Nora', 'Gil', 'es');
insert into public.profile_contacts (profile_id, email, email_normalized)
  values (pg_temp.uid('fff'), 'nora@example.test', 'nora@example.test');
-- Todo lo que puede quedar pendiente en Auth
update auth.users set confirmation_token = 'p1' || email, confirmation_sent_at = now(),
  recovery_token = 'p2' || email, recovery_sent_at = now(),
  phone_change = '59170000000', phone_change_token = 'p5',
  phone_change_sent_at = now(), reauthentication_token = 'p6' || email, reauthentication_sent_at = now()
where id in (select pg_temp.uid(suffix) from people);

-- Todo lo que la función puede cambiar, menos lo de las cuentas de `except`
create function pg_temp.snapshot(except_suffixes text[]) returns jsonb language sql as $$
  with ids as (
    select pg_temp.uid(suffix) as id from people where suffix <> all (except_suffixes)
  ), profile_ids as (
    select p.id from public.profiles p where p.user_id in (select id from ids) or p.user_id is null
  )
  select jsonb_build_object(
    'users', (select jsonb_agg(to_jsonb(u) order by u.id) from auth.users u where id in (select id from ids)),
    'roles', (select jsonb_agg(to_jsonb(r) order by user_id) from public.user_roles r where user_id in (select id from ids)),
    'contacts', (select jsonb_agg(to_jsonb(c) order by profile_id) from public.profile_contacts c where profile_id in (select id from profile_ids)),
    'identities', (select jsonb_agg(to_jsonb(i) order by i.id) from auth.identities i where user_id in (select id from ids)),
    'sessions', (select jsonb_agg(to_jsonb(s) order by s.id) from auth.sessions s where user_id in (select id from ids)),
    'tokens', (select jsonb_agg(to_jsonb(t) order by t.id) from auth.refresh_tokens t where user_id in (select id::text from ids)),
    'factors', (select jsonb_agg(to_jsonb(f) order by f.id) from auth.mfa_factors f where user_id in (select id from ids)),
    'one_time', (select jsonb_agg(to_jsonb(o) order by o.id) from auth.one_time_tokens o where user_id in (select id from ids)),
    'recovery_codes', (select jsonb_agg(to_jsonb(m) order by m.id) from auth.mfa_recovery_code_sets m where user_id in (select id from ids)),
    'passkeys', (select jsonb_agg(to_jsonb(w) order by w.id) from auth.webauthn_credentials w where user_id in (select id from ids)),
    'challenges', (select jsonb_agg(to_jsonb(w) order by w.id) from auth.webauthn_challenges w where user_id in (select id from ids)),
    'flows', (select jsonb_agg(to_jsonb(f) order by f.id) from auth.flow_state f where user_id in (select id from ids))
  )
$$;
create temporary table snapshots as select
  pg_temp.snapshot('{}') as everything,
  pg_temp.snapshot('{a1,c1,c2,c3,c4,c5}') as others;

-- Los permisos de Google. Con la fecha en '-infinity' no hay permiso.
create temporary view permits as select google_sub, account_id, claim_pending,
  authorized_at > now() - interval '1 minute' as allowed from private.google_sign_ins;
-- La admin tenía un permiso y una toma pendiente.
insert into private.google_sign_ins values ('g-b2', pg_temp.uid('b2'), true, now());

-- 1. Las que no se tocan
set local role api_writer;
select results_eq(
  format('select state, has_profile from private.link_google_account(%L, %L, %L)', c.sub, c.email, c.normalized),
  format('values (%L, %L::boolean)', 'blocked', c.has_profile),
  'HU-CUE-005 · no se vincula ' || c.title)
from (values
  ('una empleada', 'g-1', 'eva@example.test', 'eva@example.test', true),
  ('una admin, tampoco si ya tenía Google', 'g-b2', 'adela@example.test', 'adela@example.test', true),
  ('una empleada sin perfil', 'g-1', 'staff@example.test', 'staff@example.test', false),
  ('una cuenta sin activar', 'g-1', 'pending@example.test', 'pending@example.test', true),
  ('un perfil sin usuaria', 'g-1', 'nora@example.test', 'nora@example.test', true),
  ('una cuenta de inicio único', 'g-1', 'sso@example.test', 'sso@example.test', true),
  ('una cuenta con otro correo en su perfil', 'g-1', 'before@example.test', 'before@example.test', true),
  ('una cuenta sin verificar con otro correo que el de Google', 'g-b7', 'two@example.test', 'two@example.test', true),
  ('un perfil sin rol', 'g-1', 'norole@example.test', 'norole@example.test', true),
  ('un perfil sin contacto', 'g-1', 'nocontact@example.test', 'nocontact@example.test', true),
  ('una cuenta sin verificar que entra con otro correo', 'g-1', 'contact@example.test', 'contact@example.test', true),
  ('una cuenta suspendida', 'g-1', 'banned@example.test', 'banned@example.test', true),
  ('una cuenta borrada', 'g-1', 'deleted@example.test', 'deleted@example.test', true),
  ('un correo que ya es de otra cuenta de Google vinculada', 'g-1', 'renamed@example.test', 'renamed@example.test', false)
) c (title, sub, email, normalized, has_profile);
select is_empty($$ select 1 from private.link_google_account('g-1', 'new@example.test', 'new@example.test') $$,
  'HU-CUE-005 · un correo sin cuenta no devuelve ninguna fila');
reset role;
select ok(pg_temp.snapshot('{}') = (select everything from snapshots),
  'HU-CUE-005 · una cuenta que no se vincula queda sin ningún cambio');
select set_eq('select * from permits', $$ values
  ('g-b2', pg_temp.uid('b2'), true, false), ('g-1', null::uuid, false, true) $$,
  'HU-CUE-005 · sin vincular no hay permiso: se anula el anterior y la toma sigue pendiente');

-- 2. Las que se vinculan. Una toma pendiente de otra cuenta no cuenta para esta.
insert into private.google_sign_ins values ('g-a1', pg_temp.uid('a3'), true, now());
set local role api_writer;
select results_eq(
  format('select id, email, state, has_profile from private.link_google_account(%L, %L, %L)', c.sub, c.email, c.normalized),
  format('values (%L::uuid, %L, %L, %L::boolean)', pg_temp.uid(c.suffix), c.account_email, 'linked', c.has_profile),
  'HU-CUE-005 · se vincula ' || c.title)
from (values
  ('una cuenta verificada, por su correo normalizado', 'a1', 'g-a1', 'anaperez@gmail.com', 'anaperez@gmail.com', 'ana.perez@gmail.com', true),
  ('la misma cuenta la segunda vez', 'a1', 'g-a1', 'anaperez@gmail.com', 'anaperez@gmail.com', 'ana.perez@gmail.com', true),
  ('una cuenta que ya tenía Google, aunque cambie su correo', 'a3', 'g-a3', 'new@example.test', 'new@example.test', 'linked@example.test', true)
) c (title, suffix, sub, email, normalized, account_email, has_profile);
reset role;
select results_eq($$
  select email::text, encrypted_password::text, email_change::text from auth.users where id = pg_temp.uid('a1')
$$, $$ values ('ana.perez@gmail.com', 'x', 'other.ana.perez@gmail.com') $$,
  'HU-CUE-005 · una cuenta verificada conserva su correo y su contraseña');
select results_eq($$ select count(*) from auth.sessions s join auth.refresh_tokens t on t.session_id = s.id
  where s.user_id = pg_temp.uid('a1') $$, $$ values (1::bigint) $$,
  'HU-CUE-005 · una cuenta verificada conserva sus sesiones');
select results_eq($$
  select provider, provider_id, identity_data from auth.identities
  where user_id = pg_temp.uid('a1') and provider = 'google'
$$, $$ values ('google', 'g-a1',
  '{"sub": "g-a1", "email": "anaperez@gmail.com", "email_verified": true}'::jsonb) $$,
  'HU-CUE-005 · Google queda vinculado una sola vez');
select set_eq($$ select * from permits where google_sub in ('g-a1', 'g-a3') $$, $$ values
  ('g-a1', pg_temp.uid('a1'), false, true), ('g-a3', pg_temp.uid('a3'), false, true) $$,
  'HU-CUE-005 · al vincularla recibe el permiso para su cuenta, sin ninguna toma pendiente');

-- 3. Las que se toman. La otra cuenta de Google de c1 tenía permiso.
insert into private.google_sign_ins values ('g-other-c1', pg_temp.uid('c1'), true, now());
set local role api_writer;
select results_eq(
  format('select id, email, state, has_profile from private.link_google_account(%L, %L, %L)', c.sub, c.email, c.normalized),
  format('values (%L::uuid, %L, %L, %L::boolean)', pg_temp.uid(c.suffix), c.account_email, 'claimed', c.has_profile),
  'HU-CUE-005 · se toma ' || c.title)
from (values
  ('una cuenta sin verificar', 'c1', 'g-c1', 'liavega@gmail.com', 'liavega@gmail.com', 'lia.vega@gmail.com', true),
  ('una cuenta sin verificar que ya tenía Google', 'c2', 'g-c2', 'sub@example.test', 'sub@example.test', 'sub@example.test', true),
  ('un registro a medias', 'c3', 'g-c3', 'half@example.test', 'half@example.test', 'half@example.test', false),
  ('una cuenta sin perfil ni contraseña, con otra cuenta de Google', 'c4', 'g-c4', 'half.google@example.test', 'half.google@example.test', 'half.google@example.test', false),
  ('una usuaria sin perfil, contraseña ni rol', 'c5', 'g-c5', 'Half.Role@example.test', 'half.role@example.test', 'half.role@example.test', false)
) c (title, suffix, sub, email, normalized, account_email, has_profile);
reset role;
-- Un cambio de contraseña y una sesión que estaban en curso terminan después de la toma.
update auth.users set encrypted_password = 'y' where id = pg_temp.uid('c1');
insert into auth.sessions (id, user_id) values (pg_temp.uid('ec1'), pg_temp.uid('c1'));
set local role api_writer;
select results_eq($$ select state from private.link_google_account('g-c1', 'liavega@gmail.com', 'liavega@gmail.com') $$,
  $$ values ('claimed') $$, 'HU-CUE-005 · mientras la toma sigue pendiente, la cuenta se vuelve a tomar');
reset role;
create temporary view claimed as
  select suffix, pg_temp.uid(suffix) as id, email from people where suffix like 'c%';
select results_eq($$
  select c.suffix, u.email::text, u.encrypted_password::text from claimed c join auth.users u on u.id = c.id order by 1
$$, $$ select suffix, email, null::text from claimed order by 1 $$,
  'HU-CUE-005 · al tomarla se borra la contraseña y no cambia el correo de Auth');
select is_empty($$
  select c.suffix from claimed c join auth.users u on u.id = c.id
  where (u.confirmation_token, u.recovery_token, u.email_change, u.email_change_token_new,
      u.email_change_token_current, u.phone_change, u.phone_change_token, u.reauthentication_token)
      is distinct from ('', '', '', '', '', '', '', '')
    or u.email_change_confirm_status <> 0
    or num_nonnulls(u.confirmation_sent_at, u.recovery_sent_at, u.email_change_sent_at,
      u.phone_change_sent_at, u.reauthentication_sent_at) > 0
$$, 'HU-CUE-005 · al tomarla no queda nada pendiente en Auth');
select is_empty(format('select 1 from auth.%I t join claimed c on t.user_id::text = c.id::text', t),
  'HU-CUE-005 · al tomarla no queda ninguna fila en ' || t)
from unnest(array['sessions', 'refresh_tokens', 'mfa_factors', 'mfa_recovery_code_sets',
  'webauthn_credentials', 'webauthn_challenges', 'one_time_tokens', 'flow_state']) t;
select results_eq($$
  select c.suffix, i.provider, i.provider_id from claimed c join auth.identities i on i.user_id = c.id order by 1
$$, $$ select suffix, 'google', 'g-' || suffix from claimed order by 1 $$,
  'HU-CUE-005 · al tomarla solo queda la identidad de Google con la que se entra');
select set_eq('select p.* from permits p join claimed c on c.id = p.account_id',
  $$ select 'g-' || suffix, id, true as pending, true as allowed from claimed $$,
  'HU-CUE-005 · al tomarla solo queda el permiso de ese id de Google, con la toma pendiente');
select results_eq($$
  select p.user_id, pc.email_verified_at from public.profiles p
  join public.profile_contacts pc on pc.profile_id = p.id where p.user_id in (select id from claimed) order by 1
$$, $$ values (pg_temp.uid('c1'), now()), (pg_temp.uid('c2'), now()) $$,
  'HU-CUE-005 · al tomarla su correo queda verificado');
select results_eq($$ select role from public.user_roles where user_id in (pg_temp.uid('c3'), pg_temp.uid('c5')) $$,
  $$ values ('client'), ('client') $$, 'HU-CUE-005 · un registro a medias queda como clienta');
select ok(pg_temp.snapshot('{a1,c1,c2,c3,c4,c5}') = (select others from snapshots),
  'HU-CUE-005 · vincular o tomar una cuenta no cambia ninguna otra');

-- 4. Terminar la toma
insert into private.google_sign_ins values
  ('g-old', null, false, now() - interval '2 hours'),
  ('g-old-pending', pg_temp.uid('a3'), true, now() - interval '2 hours'),
  ('g-recent', null, false, now() - interval '30 minutes');
set local role api_writer;
select lives_ok($$ select private.finish_google_sign_in('g-c1') $$, 'HU-CUE-005 · la API termina la toma');
select results_eq(
  format('select state from private.link_google_account(%L, %L, %L)', sub, email, email),
  format('values (%L)', state), 'HU-CUE-005 · ' || title)
from (values
  ('g-c1', 'liavega@gmail.com', 'linked', 'terminada la toma, la cuenta solo se vincula'),
  ('g-c2', 'sub@example.test', 'claimed', 'terminar una toma no termina las demás')
) c (sub, email, state, title);
reset role;
select set_eq($$ select google_sub from private.google_sign_ins where google_sub like 'g-old%' or google_sub = 'g-recent' $$,
  array['g-old-pending', 'g-recent'], 'HU-CUE-005 · al terminar se borran los permisos viejos, no las tomas pendientes');

-- 5. Un registro en curso con ese correo
insert into auth.users (id, email, encrypted_password, created_at, raw_app_meta_data)
  select pg_temp.uid(suffix), suffix || '@example.test', 'x', now() - age, '{"provider": "email", "origin": "api"}'
  from (values ('91a', interval '4 minutes'), ('91b', '6 minutes'), ('91c', '4 minutes')) c (suffix, age);
insert into auth.identities (provider_id, user_id, identity_data, provider) values
  (pg_temp.uid('91a')::text, pg_temp.uid('91a'), '{"email": "91a@example.test"}', 'email'),
  ('g-91c', pg_temp.uid('91c'), '{"email": "91c@example.test"}', 'google');
insert into private.google_sign_ins values ('g-91a', null, false, now());
create temporary table registering as
  select to_jsonb(u) as account from auth.users u where id = pg_temp.uid('91a');
set local role api_writer;
select results_eq(
  format('select id, state, has_profile from private.link_google_account(%L, %L, %L)', 'g-' || suffix, email, email),
  format('values (%L::uuid, %L, false)', account_id, state), 'HU-CUE-005 · ' || title)
from (values
  ('91a', '91a@example.test', null, 'in_progress', 'un registro en curso no se toma'),
  ('91b', '91b@example.test', pg_temp.uid('91b'), 'claimed', 'un registro abandonado se toma'),
  ('91c', '91c@example.test', pg_temp.uid('91c'), 'claimed', 'con Google ya vinculado no es un registro en curso')
) c (suffix, email, account_id, state, title);
reset role;
select results_eq($$
  select to_jsonb(u), (select array_agg(i.provider) from auth.identities i where i.user_id = u.id),
    exists (select from public.user_roles r where r.user_id = u.id)
  from auth.users u where id = pg_temp.uid('91a')
$$, $$ select account, array['email'], false from registering $$,
  'HU-CUE-005 · un registro en curso queda sin ningún cambio');
select set_eq($$ select * from permits where google_sub = 'g-91a' $$,
  $$ values ('g-91a', null::uuid, false, false) $$, 'HU-CUE-005 · un registro en curso no da permiso');

-- 6. Una cuenta que nace con Google
insert into auth.users (id, email, raw_app_meta_data)
  values (pg_temp.uid('91'), 'google@example.test', '{"provider": "google"}');
select results_eq($$ select role from public.user_roles where user_id = pg_temp.uid('91') $$,
  $$ values ('client') $$, 'HU-CUE-005 · una cuenta que nace con Google es de clienta');
insert into auth.identities (provider_id, user_id, identity_data, provider)
  values ('g-91', pg_temp.uid('91'), '{"email": "google@example.test"}', 'google');
set local role api_writer;
select results_eq($$
  select id, email, state, has_profile
  from private.link_google_account('g-91', 'google@example.test', 'google@example.test')
$$, $$ values (pg_temp.uid('91'), 'google@example.test', 'linked', false) $$,
  'HU-CUE-005 · quien nació con Google y no tiene perfil vuelve a su cuenta');
reset role;

-- 7. Un solo perfil por correo normalizado
insert into public.profiles (id, user_id, status, first_names, last_names, locale)
  values (pg_temp.uid('f91'), pg_temp.uid('91'), 'active', 'Ana', 'Paz', 'es');
select throws_ok($$ insert into public.profile_contacts (profile_id, email, email_normalized)
  values (pg_temp.uid('f91'), 'a.naperez@gmail.com', 'anaperez@gmail.com') $$, '23505',
  'duplicate key value violates unique constraint "profile_contacts_email_normalized_key"',
  'HU-CUE-005 · Un solo perfil por correo normalizado');

-- 8. El hook: una sesión de Google se abre solo con un permiso reciente
insert into auth.users (id, email, encrypted_password, raw_app_meta_data)
  select pg_temp.uid(suffix), suffix || '@example.test', password, '{"provider": "google"}'
  from (values ('92a', null), ('92b', ''), ('92c', 'x'), ('92d', null), ('92e', null)) c (suffix, password);
insert into auth.identities (provider_id, user_id, identity_data, provider)
  select 'g-' || suffix, pg_temp.uid(suffix), '{}'::jsonb, 'google'
  from unnest(array['92a', '92b', '92c', '92d', '92e']) suffix
  union all select 'g-other', pg_temp.uid('92e'), '{}'::jsonb, 'google';
insert into public.profiles (id, user_id, status, first_names, last_names, locale)
  values (pg_temp.uid('f92d'), pg_temp.uid('92d'), 'active', 'Ana', 'Paz', 'es');

create function pg_temp.enter(suffix text, method text) returns jsonb language sql as $$
  select public.custom_access_token_hook(jsonb_build_object('user_id', pg_temp.uid(suffix),
    'authentication_method', method, 'claims', '{"amr": [{"method": "oauth"}]}'::jsonb))
$$;
-- Entra con Google cuando el único permiso es ese. Sin `age`, no hay ninguno.
create function pg_temp.enter_with_permit(suffix text, sub text, owner text, age interval)
returns jsonb language plpgsql as $$
begin
  delete from private.google_sign_ins;
  insert into private.google_sign_ins
    select sub, pg_temp.uid(owner), false, now() - age where age is not null;
  return pg_temp.enter(suffix, 'oauth');
end;
$$;
select is(pg_temp.enter_with_permit(suffix, sub, owner, age::interval) -> 'error',
  case when not enters then '{"http_code": 403, "message": "No se pudo iniciar la sesión"}'::jsonb end,
  format('HU-CUE-005 · %s con Google %s', case when enters then 'entra' else 'no entra' end, title))
from (values
  (true, 'con el permiso de su cuenta', 'a1', 'g-a1', 'a1', '59 seconds'),
  (false, 'sin permiso', 'a1', null, null, null),
  (false, 'con el permiso vencido', 'a1', 'g-a1', 'a1', '61 seconds'),
  (false, 'con el permiso anulado', 'a1', 'g-a1', 'a1', 'infinity'),
  (false, 'con su id de Google y el permiso de otra cuenta', 'a1', 'g-a1', 'a3', '0'),
  (false, 'con el permiso de un id de Google que no es suyo', 'a1', 'g-a3', 'a1', '0'),
  (true, 'una cuenta que nace con ese correo', '92a', 'g-92a', null, '0'),
  (true, 'una cuenta que nace con la contraseña vacía', '92b', 'g-92b', null, '0'),
  (false, 'una cuenta con contraseña y permiso de correo nuevo', '92c', 'g-92c', null, '0'),
  (false, 'una cuenta con perfil y permiso de correo nuevo', '92d', 'g-92d', null, '0'),
  (false, 'una cuenta con otra identidad y permiso de correo nuevo', '92e', 'g-92e', null, '0'),
  (false, 'una cuenta con el permiso vencido de correo nuevo', '92a', 'g-92a', null, '61 seconds')
) c (enters, title, suffix, sub, owner, age);
select is(pg_temp.enter_with_permit('a1', 'g-a1', 'a1', '0') #>> '{claims,user_role}', 'client',
  'HU-CUE-005 · al entrar con Google, el token lleva el rol');

-- 9. Al borrar la usuaria, su permiso no queda como uno de correo nuevo
insert into private.google_sign_ins values ('g-92a', pg_temp.uid('92a'), true, now());
delete from auth.users where id = pg_temp.uid('92a');
select is_empty($$ select 1 from private.google_sign_ins where google_sub = 'g-92a' $$,
  'HU-CUE-005 · al borrar la usuaria se borra su permiso');

-- 10. El correo de Auth no cambia
select throws_ok(format('update auth.users set %s where id = pg_temp.uid(%L)', change, 'a1'),
  '42501', 'users is immutable: UPDATE rejected', 'HU-CUE-005 · en Auth no se puede ' || title)
from (values
  ('cambiar el correo', $$email = 'x@example.test'$$),
  ('borrar el correo', 'email = null'),
  ('dejar otro correo pendiente', $$email_change = 'x@example.test'$$)
) c (title, change);
select lives_ok(format('update auth.users set %s where id = pg_temp.uid(%L)', change, 'a1'),
  'HU-CUE-005 · en Auth sí se puede ' || title)
from (values
  ('guardar lo demás, aunque ya hubiera un cambio pendiente', $$last_sign_in_at = now(), encrypted_password = 'z', email = email$$),
  ('quitar el cambio pendiente', $$email_change = ''$$)
) c (title, change);

-- 11. Permisos: la lista completa, así uno de más también falla
select results_eq($$
  select relrowsecurity, (select count(*) from pg_policy where polrelid = c.oid),
    (select count(*) from aclexplode(c.relacl) a where a.grantee <> c.relowner)
  from pg_class c where oid = 'private.google_sign_ins'::regclass
$$, $$ values (true, 0::bigint, 0::bigint) $$,
  'HU-CUE-005 · nadie lee ni escribe los permisos de Google directamente');
select set_eq(format($$
  select coalesce(r.rolname::text, 'PUBLIC')
  from pg_proc p cross join aclexplode(p.proacl) a left join pg_roles r on r.oid = a.grantee
  where p.oid = %L::regprocedure and a.grantee <> p.proowner
$$, f), array[who], format('HU-CUE-005 · solo %s ejecuta %s', who, f))
from (values
  ('private.link_google_account(text, text, text)', 'api_writer'),
  ('private.finish_google_sign_in(text)', 'api_writer'),
  ('private.has_google_permit(uuid)', 'supabase_auth_admin')
) c (f, who);

-- 12. Los demás métodos no consultan el permiso: siguen igual aunque su función no exista
drop function private.has_google_permit(uuid);
select is(pg_temp.enter('a1', method) -> 'claims',
  '{"amr": [{"method": "oauth"}], "user_role": "client"}'::jsonb,
  'HU-CUE-005 · no necesita permiso entrar con ' || coalesce(method, 'un método sin nombre'))
from unnest(array['password', 'totp', 'token_refresh', null]) method;

select * from finish();
rollback;
