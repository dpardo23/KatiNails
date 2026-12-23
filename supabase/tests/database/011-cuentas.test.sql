-- Cuentas: duplicados, aceptaciones inmutables, y quién lee y escribe cada fila.
begin;
select plan(53);
-- postgres no es superusuario: necesita ser miembro para tomar el rol (se deshace con el rollback).
grant api_writer to postgres;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@example.test'),
  ('00000000-0000-4000-8000-00000000000b', 'b@example.test'),
  ('00000000-0000-4000-8000-00000000000c', 'c@example.test'),
  ('00000000-0000-4000-8000-00000000000e', 'e@example.test');

create function pg_temp.act_as(user_id text, user_role text, aal text default 'aal1')
returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', user_id, 'role', 'authenticated', 'user_role', user_role, 'aal', aal)::text, true)
$$;
grant execute on function pg_temp.act_as to public;

-- 1. Con los claims de A, la API registra a A completa
set local role api_writer;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a', 'client');
select lives_ok($$
  insert into public.user_roles (user_id, role)
    values ('00000000-0000-4000-8000-00000000000a', 'client');
  with profile as (
    insert into public.profiles (user_id, status, first_names, last_names, locale)
    values ('00000000-0000-4000-8000-00000000000a', 'active', 'Ana', 'Pérez', 'es') returning id)
  select from profile;
  insert into public.profile_contacts (profile_id, email, email_normalized)
    select id, 'ana.perez@gmail.com', 'anaperez@gmail.com' from public.profiles
    where user_id = '00000000-0000-4000-8000-00000000000a';
  insert into public.legal_acceptances (user_id, document, version, locale, device, age_declaration)
    select '00000000-0000-4000-8000-00000000000a', d, '3.0.0', 'es', '{"type":"mobile"}', 'adult'
    from unnest(array['terms', 'privacy']) d;
$$, 'HU-CUE-001 · la API guarda la cuenta completa de una clienta, sin celular');

select lives_ok($$ insert into public.consents (user_id, type, granted)
  values ('00000000-0000-4000-8000-00000000000a', 'photos', false) $$,
  'HU-CUE-001 · la API puede guardar un consentimiento de la clienta');

-- 2. Con los claims de A, la API no escribe nada de B ni un rol del personal
select throws_ok($$ insert into public.user_roles (user_id, role)
  values ('00000000-0000-4000-8000-00000000000b', 'client') $$,
  '42501', null, 'HU-CUE-001 · con los claims de A, no hay rol para B');
select throws_ok($$ insert into public.profiles (user_id, status, first_names, last_names, locale)
  values ('00000000-0000-4000-8000-00000000000b', 'active', 'Bea', 'Rojas', 'es') $$,
  '42501', null, 'HU-CUE-001 · con los claims de A, no hay perfil para B');
select throws_ok($$ insert into public.profiles (status, first_names, last_names, locale)
  values ('pending_activation', 'Bea', 'Rojas', 'es') $$,
  '42501', null, 'HU-CUE-001 · con los claims de A, no hay perfil sin usuaria');
select throws_ok($$ insert into public.legal_acceptances
  (user_id, document, version, locale, device, age_declaration)
  values ('00000000-0000-4000-8000-00000000000b', 'terms', '3.0.0', 'es', '{}', 'adult') $$,
  '42501', null, 'HU-CUE-001 · con los claims de A, no hay aceptación de B');
select throws_ok($$ insert into public.consents (user_id, type, granted)
  values ('00000000-0000-4000-8000-00000000000b', 'photos', true) $$,
  '42501', null, 'HU-CUE-001 · con los claims de A, no hay consentimiento de B');
select throws_ok($$ insert into public.legal_acceptances
  (user_id, document, version, locale, device, age_declaration, accepted_at)
  values ('00000000-0000-4000-8000-00000000000a', 'terms', '3.0.1', 'es', '{}', 'adult', '2020-01-01') $$,
  '42501', null, 'HU-CUE-001 · la fecha de la aceptación la pone el servidor');

select pg_temp.act_as('00000000-0000-4000-8000-00000000000b', 'client');
select throws_ok(
  format($$ insert into public.user_roles (user_id, role)
    values ('00000000-0000-4000-8000-00000000000b', %L) $$, r),
  '42501', null, format('HU-CUE-001 · la API no crea el rol "%s"', r))
from unnest(array['employee', 'admin', 'backup']) r;

reset role;
select throws_ok($$ insert into public.profiles (id, user_id, status, first_names, locale)
  values (gen_random_uuid(), '00000000-0000-4000-8000-00000000000b', 'active', 'Bea', 'es') $$,
  '23502', null, 'HU-CUE-001 · un perfil siempre lleva apellidos');
select throws_ok(
  format($$ insert into public.profiles (user_id, status, first_names, last_names, locale)
    values ('00000000-0000-4000-8000-00000000000b', 'active', 'Bea', %L, 'es') $$, v),
  '23514', null, format('HU-CUE-001 · los apellidos no van vacíos ni pasan de 80: %s letras', length(v)))
from unnest(array[' ', repeat('p', 81)]) v;
select throws_ok($$ insert into public.profiles (status, first_names, last_names, locale)
  values ('active', 'Bea', 'Rojas', 'es') $$,
  '23514', null, 'HU-CUE-001 · solo una cuenta sin activar puede no tener usuaria');

-- A completa su celular y da sus permisos después de registrarse.
update public.profile_contacts set phone = '+59171234567' where email_normalized = 'anaperez@gmail.com';
insert into public.consents (user_id, type, granted)
  select '00000000-0000-4000-8000-00000000000a', t, false
  from unnest(array['promotions', 'health']) t;

-- B, C y una empleada, como datos ya guardados. Sus celulares van en claves fáciles de seguir.
insert into public.user_roles (user_id, role) values
  ('00000000-0000-4000-8000-00000000000b', 'client'),
  ('00000000-0000-4000-8000-00000000000c', 'client'),
  ('00000000-0000-4000-8000-00000000000e', 'employee');
insert into public.profiles (id, user_id, status, first_names, last_names, locale) values
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-00000000000b', 'active', 'Bea', 'Ríos', 'es'),
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-00000000000c', 'active', 'Carla', 'Ríos', 'es'),
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-00000000000e', 'active', 'Eva', 'Ríos', 'es'),
  ('00000000-0000-4000-8000-0000000000f1', null, 'pending_activation', 'Rosa', 'Ríos', 'es');
insert into public.profile_contacts (profile_id, phone, email, email_normalized) values
  ('00000000-0000-4000-8000-0000000000b1', '+59172222222', 'b@example.test', 'b@example.test'),
  ('00000000-0000-4000-8000-0000000000e1', '+59176666666', 'e@example.test', 'e@example.test');
insert into public.profile_contacts (profile_id, phone)
  values ('00000000-0000-4000-8000-0000000000f1', '+59179999999');

-- 3. Integridad de duplicados
select throws_ok($$ insert into public.profile_contacts (profile_id, phone, email, email_normalized)
  values ('00000000-0000-4000-8000-0000000000c1', '+59173333333', 'anaperez+x@gmail.com', 'anaperez@gmail.com') $$,
  '23505', 'duplicate key value violates unique constraint "profile_contacts_email_normalized_key"',
  'HU-CUE-001 · Integridad de duplicados en la base: correo normalizado repetido');
select throws_ok($$ insert into public.profile_contacts (profile_id, phone)
  values ('00000000-0000-4000-8000-0000000000c1', '+59171234567') $$,
  '23505', 'duplicate key value violates unique constraint "profile_contacts_client_phone_key"',
  'HU-CUE-001 · Integridad de duplicados en la base: celular de otra clienta');
select throws_ok($$ insert into public.profile_contacts (profile_id, phone)
  values ('00000000-0000-4000-8000-0000000000c1', '+59179999999') $$,
  '23505', null, 'HU-CUE-001 · el celular de una cuenta sin activar cuenta como repetido');
select throws_ok($$ insert into public.profile_contacts (profile_id, phone, email)
  values ('00000000-0000-4000-8000-0000000000c1', '+59173333333', 'c@example.test') $$,
  '23514', null, 'HU-CUE-001 · el correo y su forma normalizada van juntos');
select throws_ok($$ insert into public.profile_contacts (profile_id, phone)
  values ('00000000-0000-4000-8000-0000000000c1', '73333333') $$,
  '23514', null, 'HU-CUE-001 · el celular se guarda en E.164');
select lives_ok($$ insert into public.profile_contacts (profile_id, phone)
  values ('00000000-0000-4000-8000-0000000000c1', '+59176666666') $$,
  'HU-CUE-001 · el celular del personal no cuenta como repetido');
select throws_ok($$ update public.user_roles set role = 'client'
  where user_id = '00000000-0000-4000-8000-00000000000e' $$,
  '23505', null, 'HU-CUE-001 · al volver a clienta, su celular vuelve a contar');
update public.user_roles set role = 'admin' where user_id = '00000000-0000-4000-8000-00000000000b';
select is(
  (select is_client_phone from public.profile_contacts where phone = '+59172222222'), false,
  'HU-CUE-001 · al pasar a admin, su celular deja de contar');
update public.user_roles set role = 'client' where user_id = '00000000-0000-4000-8000-00000000000b';
select is(
  (select is_client_phone from public.profile_contacts where phone = '+59172222222'), true,
  'HU-CUE-001 · y vuelve a contar al volver a clienta');

delete from public.profile_contacts where profile_id = '00000000-0000-4000-8000-0000000000c1';
select lives_ok($$ insert into public.profile_contacts (profile_id, email, email_normalized) values
  ('00000000-0000-4000-8000-0000000000c1', 'c@example.test', 'c@example.test') $$,
  'HU-CUE-001 · una cuenta puede no tener celular');
select lives_ok($$ update public.profile_contacts set phone = null
  where profile_id = '00000000-0000-4000-8000-0000000000b1' $$,
  'HU-CUE-001 · dos cuentas sin celular no chocan');
update public.profile_contacts set phone = '+59172222222'
  where profile_id = '00000000-0000-4000-8000-0000000000b1';
set local role api_writer;
select is(private.is_email_taken(e.address), e.taken, format('HU-CUE-001 · el correo "%s" está tomado: %s', e.address, e.taken))
from (values ('anaperez@gmail.com', true), ('nueva@gmail.com', false)) e (address, taken);
reset role;
select results_eq($$
  select r.name from unnest(array['anon', 'authenticated', 'service_role', 'api_writer', 'api_login']) r (name)
  where has_function_privilege(r.name, 'private.is_email_taken(text)', 'execute')
$$, $$ values ('api_writer') $$, 'HU-CUE-001 · solo la API pregunta si un correo está tomado');

-- 4. Aceptaciones inmutables, para cualquier rol
reset role;
select throws_ok(
  format('set local role %I; %s public.legal_acceptances %s', r, c.verb, c.rest),
  '42501', null,
  format('HU-CUE-001 · Registro de aceptación inmutable: %s no puede %s', r, c.verb))
from unnest(array['api_writer', 'postgres']) r,
  (values ('update', $$set version = '9.9.9'$$), ('delete from', ''), ('truncate', '')) c (verb, rest);
reset role;
select throws_ok($$ delete from auth.users where id = '00000000-0000-4000-8000-00000000000a' $$,
  '23503', null, 'HU-CUE-001 · una usuaria con perfil no se borra');
select throws_ok($$ update public.consents set granted = true $$,
  '42501', null, 'HU-CUE-001 · un consentimiento nunca se edita');

-- 5. Lectura: cada clienta, lo suyo
insert into public.legal_acceptances (user_id, document, version, locale, device, age_declaration)
  values ('00000000-0000-4000-8000-00000000000b', 'terms', '3.0.0', 'es', '{}', 'adult');
insert into public.consents (user_id, type, granted)
  values ('00000000-0000-4000-8000-00000000000b', 'photos', true);

create temporary view visible_rows with (security_invoker = true) as
  select (select array_agg(role) from public.user_roles) as roles,
    (select array_agg(first_names) from public.profiles) as names,
    (select array_agg(phone) from public.profile_contacts) as phones,
    (select count(*) from public.legal_acceptances) as acceptances,
    (select count(*) from public.consents) as consents;
grant select on visible_rows to authenticated;

set local role authenticated;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a', 'client');
select results_eq('select * from visible_rows', $$
  values (array['client'], array['Ana'], array['+59171234567'], 2::bigint, 3::bigint)
$$, 'HU-CUE-001 · Permisos de las tablas del registro: una clienta lee solo lo suyo');
select pg_temp.act_as('00000000-0000-4000-8000-00000000000e', 'employee', 'aal1');
select results_eq('select names, phones from visible_rows', $$ values (null::text[], null::text[]) $$,
  'HU-CUE-001 · el personal sin segundo factor no lee ni lo suyo');
select pg_temp.act_as('00000000-0000-4000-8000-00000000000e', 'employee', 'aal2');
select results_eq('select names, phones from visible_rows',
  $$ values (array['Eva'], array['+59176666666']) $$,
  'HU-CUE-001 · el personal con segundo factor lee lo suyo');

-- 6. Borrar una cuenta: primero sus filas, después la usuaria. Sus aceptaciones quedan.
reset role;
delete from public.profiles where user_id = '00000000-0000-4000-8000-00000000000a';
select throws_ok($$ delete from auth.users where id = '00000000-0000-4000-8000-00000000000a' $$,
  '23503', null, 'HU-CUE-001 · una usuaria con consentimientos tampoco se borra');
delete from public.consents where user_id = '00000000-0000-4000-8000-00000000000a';
select lives_ok($$ delete from auth.users where id = '00000000-0000-4000-8000-00000000000a' $$,
  'HU-CUE-001 · sin sus filas, la usuaria se borra');
select is((select count(*) from public.legal_acceptances
  where user_id = '00000000-0000-4000-8000-00000000000a'), 2::bigint,
  'HU-CUE-001 · sus aceptaciones siguen');
select throws_ok($$ delete from public.legal_acceptances
  where user_id = '00000000-0000-4000-8000-00000000000a' $$,
  '42501', null, 'HU-CUE-001 · y siguen inmutables');

-- 7. Alta a medias: usuaria de la API, sin perfil. Propia si lleva la misma marca; si no, en curso
-- hasta los 5 minutos y abandonada después.
insert into auth.users (id, email, raw_app_meta_data, created_at) values
  ('00000000-0000-4000-8000-000000000011', 'orphan@example.test', '{"origin":"api","idempotency_mark":"otra"}', now() - interval '6 minutes'),
  ('00000000-0000-4000-8000-000000000012', 'recent@example.test', '{"origin":"api","idempotency_mark":"otra"}', now() - interval '4 minutes'),
  ('00000000-0000-4000-8000-000000000013', 'google@example.test', '{"provider":"google","idempotency_mark":"propia"}', now() - interval '1 day'),
  ('00000000-0000-4000-8000-000000000014', 'linked@example.test', '{"origin":"api","idempotency_mark":"propia"}', now() - interval '1 day'),
  ('00000000-0000-4000-8000-000000000015', 'complete@example.test', '{"origin":"api","idempotency_mark":"propia"}', now() - interval '1 day'),
  ('00000000-0000-4000-8000-000000000016', 'own@example.test', '{"origin":"api","idempotency_mark":"propia"}', now() - interval '1 minute'),
  ('00000000-0000-4000-8000-000000000017', 'unmarked@example.test', '{"origin":"api"}', now() - interval '1 minute');
insert into auth.identities (user_id, provider, provider_id, identity_data) values
  ('00000000-0000-4000-8000-000000000014', 'google', 'g-1', '{"sub":"g-1"}');
insert into public.profiles (user_id, status, first_names, last_names, locale)
  values ('00000000-0000-4000-8000-000000000015', 'active', 'Dina', 'Rojas', 'es');
set local role api_writer;
select is(
  (select row(o.id, o.state)::text from private.find_orphan_registration(c.email, 'propia') o),
  c.expected,
  'HU-CUE-001 · alta a medias: ' || c.title)
from (values
  ('la propia, aunque sea reciente', 'own@example.test', '(00000000-0000-4000-8000-000000000016,own)'),
  ('otra de más de 5 minutos, abandonada', 'orphan@example.test', '(00000000-0000-4000-8000-000000000011,abandoned)'),
  ('otra de menos de 5 minutos, en curso y sin su id', 'recent@example.test', '(,in_progress)'),
  ('sin marca, en curso', 'unmarked@example.test', '(,in_progress)'),
  ('no si entró con Google', 'google@example.test', null),
  ('no si unió su cuenta con Google', 'linked@example.test', null),
  ('no si tiene perfil, aunque sea propia', 'complete@example.test', null),
  ('no si el correo no es exacto', 'rphan@example.test', null)) c (title, email, expected);
reset role;
select results_eq($$
  select r.name from unnest(array['anon', 'authenticated', 'service_role', 'api_writer', 'api_login']) r (name)
  where has_function_privilege(r.name, 'private.find_orphan_registration(text, text)', 'execute')
$$, $$ values ('api_writer') $$, 'HU-CUE-001 · solo la API busca altas a medias');

select * from finish();
rollback;
