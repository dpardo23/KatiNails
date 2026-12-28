-- Recuperar la contraseña: quién toca los códigos, qué evento sale sin sesión y qué cuenta se encuentra.
-- cspell:ignore aclexplode proacl proowner
begin;
select plan(60);
-- postgres no es superusuario: necesita ser miembro para tomar el rol (se deshace con el rollback).
grant api_writer to postgres;

-- Ana es clienta; Eva, empleada; Adela, admin. Lía es clienta sin celular ni contraseña.
insert into auth.users (id, email, encrypted_password, is_sso_user) values
  ('00000000-0000-4000-8000-00000000000a', 'ana.paz@example.test', 'x', false),
  ('00000000-0000-4000-8000-00000000000b', 'eva@example.test', 'x', false),
  ('00000000-0000-4000-8000-00000000000c', 'adela@example.test', 'x', false),
  ('00000000-0000-4000-8000-00000000000d', 'lia@example.test', null, false),
  ('00000000-0000-4000-8000-00000000000e', 'backup@example.test', 'x', false),
  ('00000000-0000-4000-8000-00000000000f', 'sso@example.test', null, true),
  ('00000000-0000-4000-8000-000000000010', 'noprofile@example.test', 'x', false),
  ('00000000-0000-4000-8000-000000000011', 'pending@example.test', 'x', false);
insert into public.user_roles (user_id, role) values
  ('00000000-0000-4000-8000-00000000000a', 'client'),
  ('00000000-0000-4000-8000-00000000000b', 'employee'),
  ('00000000-0000-4000-8000-00000000000c', 'admin'),
  ('00000000-0000-4000-8000-00000000000d', 'client'),
  ('00000000-0000-4000-8000-00000000000e', 'backup'),
  ('00000000-0000-4000-8000-00000000000f', 'client'),
  ('00000000-0000-4000-8000-000000000010', 'client'),
  ('00000000-0000-4000-8000-000000000011', 'employee');
insert into public.profiles (id, user_id, status, first_names, last_names, locale) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000000a', 'active', 'Ana', 'Paz', 'es'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-00000000000b', 'active', 'Eva', 'Rojas', 'en'),
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-00000000000c', 'active', 'Adela', 'Luna', 'pt'),
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-00000000000d', 'active', 'Lía', 'Vega', 'es'),
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-00000000000e', 'active', 'Copia', 'Copia', 'es'),
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-00000000000f', 'active', 'Sol', 'Mar', 'es'),
  ('00000000-0000-4000-8000-000000000111', '00000000-0000-4000-8000-000000000011', 'pending_activation', 'Nora', 'Gil', 'es');
-- El correo que se compara para buscar duplicados es otro: con él no se encuentra la cuenta.
insert into public.profile_contacts (profile_id, phone, email, email_normalized) values
  ('00000000-0000-4000-8000-0000000000a1', '+59171234567', 'ana.paz@example.test', 'anapaz@example.test'),
  ('00000000-0000-4000-8000-0000000000b1', null, 'eva@example.test', 'eva@example.test');

create function pg_temp.act_as(user_id text, user_role text, aal text) returns void language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('sub', user_id, 'user_role', user_role, 'aal', aal)::text, true)
$$;
create function pg_temp.act_without_session() returns void language sql as $$
  select set_config('request.jwt.claims', '', true)
$$;
grant execute on function pg_temp.act_as, pg_temp.act_without_session to public;

-- Un código de cada tipo de Ana, y uno de verificación de Eva
insert into private.email_codes (user_id, kind, id, code_hash) values
  ('00000000-0000-4000-8000-00000000000a', 'email_verification', gen_random_uuid(), sha256('a')),
  ('00000000-0000-4000-8000-00000000000a', 'password_reset', gen_random_uuid(), sha256('a')),
  ('00000000-0000-4000-8000-00000000000b', 'email_verification', gen_random_uuid(), sha256('b'));
insert into private.password_reset_decoys (bucket) values (repeat('a', 64));

-- 1. Nadie lee los códigos. El mensaje distingue el permiso de la política.
create temporary view attempts as select * from (values
  (1, 'leer', 'email_codes', 'select 1 from private.email_codes'),
  (2, 'insertar', 'email_codes', $$ insert into private.email_codes (user_id, kind, id, code_hash)
    values ('00000000-0000-4000-8000-00000000000b', 'password_reset', gen_random_uuid(), sha256('x')) $$),
  (3, 'cambiar', 'email_codes', 'update private.email_codes set attempts = 0'),
  (4, 'borrar', 'email_codes', 'delete from private.email_codes'),
  (5, 'leer', 'password_reset_decoys', 'select 1 from private.password_reset_decoys'),
  (6, 'insertar', 'password_reset_decoys',
    $$ insert into private.password_reset_decoys (bucket) values (repeat('b', 64)) $$),
  (7, 'cambiar', 'password_reset_decoys', 'update private.password_reset_decoys set attempts = 0'),
  (8, 'borrar', 'password_reset_decoys', 'delete from private.password_reset_decoys')
) a (position, title, table_name, command);
grant select on attempts to public;

set local role anon;
select throws_ok(command, '42501', 'permission denied for table ' || table_name,
  format('HU-CUE-006 · Nadie lee los códigos: anon no puede %s %s', title, table_name))
from attempts order by position;
reset role;
set local role authenticated;
select throws_ok(command, '42501', 'permission denied for table ' || table_name,
  format('HU-CUE-006 · Nadie lee los códigos: authenticated no puede %s %s', title, table_name))
from attempts order by position;
reset role;

-- 2. La API sin sesión: solo los códigos para recuperar la contraseña
set local role api_writer;
select pg_temp.act_without_session();
select results_eq($$ select distinct kind from private.email_codes $$, $$ values ('password_reset') $$,
  'HU-CUE-006 · sin sesión, la API no ve los códigos de verificación');
select lives_ok($$ insert into private.email_codes (user_id, kind, id, code_hash) values
  ('00000000-0000-4000-8000-00000000000b', 'password_reset', gen_random_uuid(), sha256('b')) $$,
  'HU-CUE-006 · sin sesión, la API guarda el código del personal');
select results_eq($$
  insert into private.email_codes (user_id, kind, id, code_hash) values
    ('00000000-0000-4000-8000-00000000000a', 'password_reset',
      '00000000-0000-4000-8000-0000000000c2', sha256('a2'))
  on conflict (user_id, kind) do update set id = excluded.id, code_hash = excluded.code_hash,
    attempts = default, created_at = default, expires_at = default
  returning id::text, code_hash, attempts, expires_at - created_at
$$, $$ values ('00000000-0000-4000-8000-0000000000c2', sha256('a2'), 0, interval '10 minutes') $$,
  'HU-CUE-006 · un código nuevo reemplaza al anterior y vence a los 10 minutos');
select results_eq($$ select attempts from private.email_codes
  where user_id = '00000000-0000-4000-8000-00000000000a' for update $$, $$ values (0) $$,
  'HU-CUE-006 · sin sesión, la API bloquea el código que comprueba');
select results_eq($$ update private.email_codes set attempts = 1
  where user_id = '00000000-0000-4000-8000-00000000000a' returning kind, attempts $$,
  $$ values ('password_reset', 1) $$,
  'HU-CUE-006 · sin sesión, la API cuenta los intentos y no toca el de verificación');
select is_empty($$ update private.email_codes set attempts = 5 where kind = 'email_verification' returning 1 $$,
  'HU-CUE-006 · sin sesión, la API no cambia un código de verificación');
select throws_ok($$ insert into private.email_codes (user_id, kind, id, code_hash) values
  ('00000000-0000-4000-8000-00000000000c', 'email_verification', gen_random_uuid(), sha256('c')) $$,
  '42501', 'new row violates row-level security policy for table "email_codes"',
  'HU-CUE-006 · sin sesión, la API no guarda un código de verificación');
select throws_ok('delete from private.email_codes', '42501', 'permission denied for table email_codes',
  'HU-CUE-006 · la API no borra códigos');

-- 3. La API con la sesión de otra persona
select pg_temp.act_as('00000000-0000-4000-8000-00000000000d', 'client', 'aal1');
select is_empty('select 1 from private.email_codes',
  'HU-CUE-006 · con la sesión de otra persona, la API no ve ningún código ajeno');
select is_empty('update private.email_codes set attempts = 5 returning 1',
  'HU-CUE-006 · con la sesión de otra persona, la API no cambia un código ajeno');
select throws_ok($$ insert into private.email_codes (user_id, kind, id, code_hash) values
  ('00000000-0000-4000-8000-00000000000c', 'password_reset', gen_random_uuid(), sha256('c')) $$,
  '42501', 'new row violates row-level security policy for table "email_codes"',
  'HU-CUE-006 · con la sesión de otra persona, la API no guarda un código ajeno');

-- Con su propia sesión, solo el código de verificación
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a', 'client', 'aal1');
select results_eq('select kind from private.email_codes', $$ values ('email_verification') $$,
  'HU-CUE-006 · con su sesión, la API ve solo el código de verificación propio');
select results_eq('update private.email_codes set attempts = 2 returning kind, attempts',
  $$ values ('email_verification', 2) $$,
  'HU-CUE-006 · con su sesión, la API cambia solo el código de verificación propio');
select pg_temp.act_as('00000000-0000-4000-8000-00000000000d', 'client', 'aal1');
select throws_ok($$ insert into private.email_codes (user_id, kind, id, code_hash) values
  ('00000000-0000-4000-8000-00000000000d', 'password_reset', gen_random_uuid(), sha256('d')) $$,
  '42501', 'new row violates row-level security policy for table "email_codes"',
  'HU-CUE-006 · con su sesión, la API no guarda un código para recuperar la contraseña');
select lives_ok($$ insert into private.email_codes (user_id, kind, id, code_hash) values
  ('00000000-0000-4000-8000-00000000000d', 'email_verification', gen_random_uuid(), sha256('d')) $$,
  'HU-CUE-006 · con su sesión, la API guarda el código de verificación propio');
reset role;

select throws_ok($$ insert into private.email_codes (user_id, kind, id, code_hash) values
  ('00000000-0000-4000-8000-00000000000c', 'other', gen_random_uuid(), sha256('c')) $$,
  '23514', null, 'HU-CUE-006 · un tipo de código desconocido no se guarda');

-- 4. Outbox: sin sesión sale un solo evento
set local role api_writer;
select pg_temp.act_without_session();
select lives_ok($$ insert into public.outbox (event, payload) values ('password_reset_requested', '{}') $$,
  'HU-CUE-006 · sin sesión, la API pide el correo del código');
select throws_ok(format($$ insert into public.outbox (event, payload) values (%L, '{}') $$, event),
  '42501', 'new row violates row-level security policy "staff_requires_aal2" for table "outbox"',
  'HU-CUE-006 · sin sesión, la API no publica ' || event)
from unnest(array['email_verification_requested', 'password_reset_requested_x', 'x']) event;
select set_config('request.jwt.claims', '{"role":"authenticated","aal":"aal1"}', true);
select lives_ok($$ insert into public.outbox (event, payload) values ('password_reset_requested', '{}') $$,
  'HU-CUE-006 · con claims sin persona, la API pide el correo del código');
select throws_ok($$ insert into public.outbox (event, payload) values ('email_verification_requested', '{}') $$,
  '42501', 'new row violates row-level security policy "staff_requires_aal2" for table "outbox"',
  'HU-CUE-006 · con claims sin persona, la API no publica otro evento');
select pg_temp.act_as('00000000-0000-4000-8000-00000000000b', 'employee', 'aal1');
select throws_ok($$ insert into public.outbox (event, payload) values ('password_reset_requested', '{}') $$,
  '42501', 'new row violates row-level security policy "staff_requires_aal2" for table "outbox"',
  'HU-CUE-006 · el personal con aal1 tampoco publica ese evento');
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a', 'client', 'aal1');
select lives_ok($$ insert into public.outbox (event, payload) values ('email_verification_requested', '{}') $$,
  'HU-CUE-006 · una clienta sigue publicando sus eventos');

-- 5. Búsqueda de la cuenta
select pg_temp.act_without_session();
select results_eq(
  format('select id::text, role, locale, first_names, last_names, phone from private.find_password_reset_account(%L)', c.email),
  format('values (%L, %L, %L, %L, %L, %L::text)', c.id, c.role, c.locale, c.first_names, c.last_names, c.phone),
  'HU-CUE-006 · la búsqueda encuentra ' || c.title)
from (values
  ('a una clienta', 'ana.paz@example.test', '00000000-0000-4000-8000-00000000000a', 'client', 'es', 'Ana', 'Paz', '+59171234567'),
  ('a una empleada sin celular', 'eva@example.test', '00000000-0000-4000-8000-00000000000b', 'employee', 'en', 'Eva', 'Rojas', null),
  ('a una admin sin contacto', 'adela@example.test', '00000000-0000-4000-8000-00000000000c', 'admin', 'pt', 'Adela', 'Luna', null),
  ('a quien no tiene contraseña', 'lia@example.test', '00000000-0000-4000-8000-00000000000d', 'client', 'es', 'Lía', 'Vega', null)
) c (title, email, id, role, locale, first_names, last_names, phone);
select is_empty(format('select 1 from private.find_password_reset_account(%L)', c.email),
  'HU-CUE-006 · la búsqueda no devuelve ' || c.title)
from (values
  ('un correo sin cuenta', 'nadie@example.test'),
  ('un correo parecido', 'anapaz@example.test'),
  ('una cuenta sin perfil', 'noprofile@example.test'),
  ('a una empleada sin activar', 'pending@example.test'),
  ('una cuenta de inicio único', 'sso@example.test'),
  ('el rol técnico', 'backup@example.test'),
  ('nada sin correo', null)
) c (title, email);

-- 6. Intentos de un correo sin cuenta
select results_eq($$ insert into private.password_reset_decoys (bucket) values (repeat('b', 64))
  returning attempts, expires_at - created_at $$, $$ values (0, interval '10 minutes') $$,
  'HU-CUE-006 · sin cuenta, los intentos nacen en cero y vencen a los 10 minutos');
select results_eq($$ update private.password_reset_decoys set attempts = attempts + 1
  where bucket = repeat('b', 64) returning attempts $$, $$ values (1) $$,
  'HU-CUE-006 · la API cuenta los intentos de un correo sin cuenta');
select results_eq($$ delete from private.password_reset_decoys where bucket = repeat('b', 64)
  returning attempts $$, $$ values (1) $$, 'HU-CUE-006 · la API borra los intentos vencidos');
select results_eq($$ select attempts from private.password_reset_decoys
  where bucket in (repeat('a', 64), repeat('b', 64)) $$, $$ values (0) $$,
  'HU-CUE-006 · borrar una huella no toca las demás');
select throws_ok($$ insert into private.password_reset_decoys (bucket) values ('ana@example.test') $$,
  '23514', null, 'HU-CUE-006 · un correo en claro no se guarda');
select throws_ok($$ update private.password_reset_decoys set attempts = 6 where bucket = repeat('a', 64) $$,
  '23514', null, 'HU-CUE-006 · sin cuenta tampoco hay más de 5 intentos');
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a', 'client', 'aal1');
select is_empty('select 1 from private.password_reset_decoys',
  'HU-CUE-006 · con sesión, la API no ve los intentos de un correo sin cuenta');
select throws_ok($$ insert into private.password_reset_decoys (bucket) values (repeat('c', 64)) $$,
  '42501', 'new row violates row-level security policy for table "password_reset_decoys"',
  'HU-CUE-006 · con sesión, la API no guarda intentos de un correo sin cuenta');
reset role;

-- 7. Quién ejecuta la búsqueda: la lista completa, así un permiso de más también falla
select set_eq($$
  select coalesce(r.rolname::text, 'PUBLIC')
  from pg_proc p cross join aclexplode(p.proacl) a left join pg_roles r on r.oid = a.grantee
  where p.oid = 'private.find_password_reset_account(text)'::regprocedure and a.grantee <> p.proowner
$$, array['api_writer'], 'HU-CUE-006 · solo la API busca una cuenta por su correo');

select * from finish();
rollback;
