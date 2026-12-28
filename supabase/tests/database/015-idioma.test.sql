-- Idioma de la cuenta: cada persona lee el suyo y solo la API lo cambia.
begin;
select plan(13);
-- postgres no es superusuario: necesita ser miembro para tomar el rol (se deshace con el rollback).
grant api_writer to postgres;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@example.test'),
  ('00000000-0000-4000-8000-00000000000b', 'b@example.test'),
  ('00000000-0000-4000-8000-00000000000e', 'e@example.test');
insert into public.user_roles (user_id, role) values
  ('00000000-0000-4000-8000-00000000000a', 'client'),
  ('00000000-0000-4000-8000-00000000000b', 'client'),
  ('00000000-0000-4000-8000-00000000000e', 'employee');
insert into public.profiles (user_id, status, first_names, last_names, locale) values
  ('00000000-0000-4000-8000-00000000000a', 'active', 'Lucía', 'Ríos', 'es'),
  ('00000000-0000-4000-8000-00000000000b', 'active', 'Bea', 'Ríos', 'pt'),
  ('00000000-0000-4000-8000-00000000000e', 'active', 'Eva', 'Ríos', 'es');

create function pg_temp.act_as(user_id text, user_role text, aal text default 'aal1')
returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', user_id, 'role', 'authenticated', 'user_role', user_role, 'aal', aal)::text, true)
$$;
grant execute on function pg_temp.act_as to public;
-- Lo guardado de verdad, visto como postgres.
create temporary view saved_locales as
  select p.first_names, p.locale from public.profiles p join auth.users u on u.id = p.user_id
  where u.email in ('a@example.test', 'b@example.test', 'e@example.test') order by p.first_names;

-- 1. Sin pasar por la API: solo lectura, y solo lo suyo
set local role authenticated;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a', 'client');
select results_eq('select first_names, locale from public.profiles', $$ values ('Lucía', 'es') $$,
  'HU-GEN-007 · Cada cuenta lee solo su idioma');
select throws_ok($$ update public.profiles set locale = 'en' $$,
  '42501', null, 'HU-GEN-007 · authenticated no cambia el idioma sin pasar por la API');

-- 2. La API, con los claims de A. Sin where: así solo la política de cambio protege las otras filas,
-- porque un where también aplica la de lectura.
reset role;
set local role api_writer;
select lives_ok($$ update public.profiles set locale = 'en' $$,
  'HU-GEN-007 · la API cambia el idioma de una cuenta');
reset role;
select results_eq('select * from saved_locales',
  $$ values ('Bea', 'pt'), ('Eva', 'es'), ('Lucía', 'en') $$,
  'HU-GEN-007 · con los claims de A, solo cambia el idioma de A');
set local role api_writer;
select is_empty($$ update public.profiles set locale = 'es'
  where user_id = '00000000-0000-4000-8000-00000000000b' returning user_id $$,
  'HU-GEN-007 · con los claims de A, un cambio a B no toca ninguna fila');

select throws_ok(
  format('update public.profiles set %I = %L', c.name, c.value),
  '42501', null, format('HU-GEN-007 · la API no cambia "%s" del perfil', c.name))
from (values ('first_names', 'Otra'), ('status', 'pending_activation'),
  ('user_id', '00000000-0000-4000-8000-00000000000b')) c (name, value);

select throws_ok($$ update public.profiles set locale = 'fr' $$,
  '23514', null, 'HU-GEN-007 · Solo valores válidos en la base');

-- 3. El personal necesita el segundo factor. Sin él no hay error: no toca ninguna fila.
select pg_temp.act_as('00000000-0000-4000-8000-00000000000e', 'employee', 'aal1');
select lives_ok($$ update public.profiles set locale = 'pt' $$,
  'HU-GEN-007 · el cambio del personal sin segundo factor no da error');
reset role;
select is(
  (select locale from public.profiles where user_id = '00000000-0000-4000-8000-00000000000e'),
  'es', 'HU-GEN-007 · el personal sin segundo factor no cambia su idioma');
set local role api_writer;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000e', 'employee', 'aal2');
select lives_ok($$ update public.profiles set locale = 'pt' $$,
  'HU-GEN-007 · la API cambia el idioma del personal con segundo factor');
reset role;
select results_eq('select * from saved_locales',
  $$ values ('Bea', 'pt'), ('Eva', 'pt'), ('Lucía', 'en') $$,
  'HU-GEN-007 · el personal con segundo factor cambia solo su idioma');

select * from finish();
rollback;
