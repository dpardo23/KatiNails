-- Códigos por correo y envío del outbox: quién los toca, qué viaja por pg_net y qué reintenta el barrido.
-- cspell:ignore aclitem aclexplode attacl attname attrelid jobname proacl proname proowner relacl
-- cspell:ignore relowner setof
begin;
select plan(49);
grant api_writer, outbox_dispatcher to postgres;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'ana@example.test'),
  ('00000000-0000-4000-8000-00000000000b', 'bea@example.test');
insert into public.profiles (id, user_id, status, first_names, last_names, locale) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000000a', 'active', 'Ana', 'Paz', 'es'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-00000000000b', 'active', 'Bea', 'Paz', 'es');
insert into public.profile_contacts (profile_id, email, email_normalized) values
  ('00000000-0000-4000-8000-0000000000a1', 'ana@example.test', 'ana@example.test'),
  ('00000000-0000-4000-8000-0000000000b1', 'bea@example.test', 'bea@example.test');

create function pg_temp.act_as(user_id text) returns void language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('sub', user_id, 'user_role', 'client', 'aal', 'aal1')::text, true)
$$;
grant execute on function pg_temp.act_as to public;

-- Todos los permisos de una tabla, sin contar a su dueño. Sin columna: vale para la tabla entera.
create function pg_temp.table_grants(target regclass)
returns table (grantee text, privilege text, column_name text) language sql as $$
  select coalesce(r.rolname::text, 'PUBLIC'), a.privilege_type, g.column_name
  from (
    select c.relacl as acl, null::text as column_name, c.relowner from pg_class c where c.oid = target
    union all
    select t.attacl, t.attname::text, c.relowner
    from pg_class c join pg_attribute t on t.attrelid = c.oid where c.oid = target
  ) g cross join aclexplode(g.acl) a left join pg_roles r on r.oid = a.grantee
  where a.grantee <> g.relowner
$$;
create function pg_temp.function_grants(target regprocedure) returns setof text language sql as $$
  select coalesce(r.rolname::text, 'PUBLIC')
  from pg_proc p cross join aclexplode(p.proacl) a left join pg_roles r on r.oid = a.grantee
  where p.oid = target and a.grantee <> p.proowner
$$;

-- 1. Tabla de códigos
select columns_are('private', 'email_codes',
  array['user_id', 'kind', 'id', 'code_hash', 'attempts', 'created_at', 'expires_at'],
  'HU-CUE-002 · Solo se guarda la huella del código: con su vencimiento y sus intentos');
select set_eq($$ select * from pg_temp.table_grants('private.email_codes') $$, $$ values
  ('api_writer', 'SELECT', null),
  ('api_writer', 'INSERT', 'user_id'), ('api_writer', 'INSERT', 'kind'),
  ('api_writer', 'INSERT', 'id'), ('api_writer', 'INSERT', 'code_hash'),
  ('api_writer', 'UPDATE', 'id'), ('api_writer', 'UPDATE', 'code_hash'),
  ('api_writer', 'UPDATE', 'attempts'), ('api_writer', 'UPDATE', 'created_at'),
  ('api_writer', 'UPDATE', 'expires_at')
$$, 'HU-CUE-002 · Nadie lee los códigos: solo api_writer tiene permisos');
select throws_ok(format('set local role %I; %s', r, command), '42501', null,
  format('HU-CUE-002 · Nadie lee los códigos: %s no puede %s', r, split_part(command, ' ', 1)))
from unnest(array['anon', 'authenticated']) r, unnest(array[
  'select 1 from private.email_codes',
  $$insert into private.email_codes (user_id, kind, id, code_hash)
    values ('00000000-0000-4000-8000-00000000000a', 'email_verification', gen_random_uuid(), sha256('x'))$$,
  'update private.email_codes set attempts = 0',
  'delete from private.email_codes']) command;
reset role;

insert into private.email_codes (user_id, kind, id, code_hash) values
  ('00000000-0000-4000-8000-00000000000b', 'email_verification', gen_random_uuid(), sha256('b'));
set local role api_writer;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a');
select lives_ok($$ insert into private.email_codes (user_id, kind, id, code_hash) values
  ('00000000-0000-4000-8000-00000000000a', 'email_verification', gen_random_uuid(), sha256('a')) $$,
  'HU-CUE-002 · la API guarda el código de la persona');
select results_eq($$ select user_id::text, attempts, expires_at - created_at from private.email_codes $$,
  $$ values ('00000000-0000-4000-8000-00000000000a', 0, interval '10 minutes') $$,
  'HU-CUE-002 · nace sin intentos, vence a los 10 minutos y solo se ve el propio');
select throws_ok($$ insert into private.email_codes (user_id, kind, id, code_hash) values
  ('00000000-0000-4000-8000-00000000000b', 'email_verification', gen_random_uuid(), sha256('a')) $$,
  '42501', null, 'HU-CUE-002 · la API no guarda un código a nombre de otra persona');
select is_empty($$ update private.email_codes set attempts = 5
  where user_id = '00000000-0000-4000-8000-00000000000b' returning 1 $$,
  'HU-CUE-002 · la API no cambia el código de otra persona');
select throws_ok('delete from private.email_codes', '42501', null, 'HU-CUE-002 · la API no borra códigos');
select throws_ok($$ update private.email_codes set code_hash = '482913' $$, '23514', null,
  'HU-CUE-002 · un código en claro no se guarda');
select lives_ok('update private.email_codes set attempts = 5', 'HU-CUE-002 · la API cuenta los intentos');
select throws_ok('update private.email_codes set attempts = 6', '23514', null,
  'HU-CUE-002 · no hay más de 5 intentos');
select results_eq($$
  insert into private.email_codes (user_id, kind, id, code_hash) values
    ('00000000-0000-4000-8000-00000000000a', 'email_verification',
      '00000000-0000-4000-8000-0000000000c2', sha256('a2'))
  on conflict (user_id, kind) do update set id = excluded.id, code_hash = excluded.code_hash,
    attempts = default, created_at = default, expires_at = default
  returning id::text, code_hash, attempts
$$, $$ values ('00000000-0000-4000-8000-0000000000c2', sha256('a2'), 0) $$,
  'HU-CUE-002 · un código nuevo reemplaza al anterior y empieza sin intentos');

-- 2. Correo verificado
select results_eq($$ select profile_id::text from public.profile_contacts for update $$,
  $$ values ('00000000-0000-4000-8000-0000000000a1') $$,
  'HU-CUE-002 · la API bloquea solo el contacto propio');
select results_eq($$ update public.profile_contacts set email_verified_at = now() returning profile_id::text $$,
  $$ values ('00000000-0000-4000-8000-0000000000a1') $$,
  'HU-CUE-002 · la API verifica solo el correo propio');
select throws_ok($$ update public.profile_contacts set email = 'otra@example.test' $$, '42501', null,
  'HU-CUE-002 · la API no cambia nada más del contacto');
reset role;

-- 3. Permisos del envío
select set_eq($$ select * from pg_temp.table_grants('public.outbox') $$, $$ values
  ('api_writer', 'INSERT', 'event'), ('api_writer', 'INSERT', 'payload'),
  ('outbox_dispatcher', 'SELECT', null),
  ('outbox_dispatcher', 'UPDATE', 'payload'), ('outbox_dispatcher', 'UPDATE', 'sent_at'),
  ('outbox_dispatcher', 'UPDATE', 'discard_reason'), ('outbox_dispatcher', 'UPDATE', 'dispatch_nonce')
$$, 'HU-CUE-002 · la API solo inserta eventos y outbox_dispatcher solo los lee y los cierra');
select is_empty($$ select * from pg_temp.table_grants('private.outbox_settings') $$,
  'HU-CUE-002 · nadie toca la dirección del envío');
select results_eq($$
  select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole,
    exists (select from pg_auth_members a where a.member = r.oid)
  from pg_roles r where rolname = 'outbox_dispatcher'
$$, $$ values (true, false, false, false, false, false) $$,
  'HU-CUE-002 · outbox_dispatcher se conecta, no salta RLS ni toma otro rol');
select set_eq($$
  select c.oid::regclass::text from pg_class c
  where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and (has_table_privilege('outbox_dispatcher', c.oid, 'select, insert, update, delete, truncate, references, trigger, maintain')
      or has_any_column_privilege('outbox_dispatcher', c.oid, 'select, insert, update, references'))
$$, array['outbox'], 'HU-CUE-002 · outbox_dispatcher no toca ninguna otra tabla');
select is_empty($$
  select p.oid::regprocedure from pg_proc p
  where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
    and has_function_privilege('outbox_dispatcher', p.oid, 'execute')
$$, 'HU-CUE-002 · outbox_dispatcher no ejecuta ninguna función propia');
select set_eq($$ select pg_temp.function_grants('private.sweep_outbox()') $$, array['system_jobs'],
  'HU-CUE-002 · solo las tareas programadas ejecutan el barrido');
select is_empty($$
  select * from pg_temp.function_grants('private.request_dispatch(bigint, bytea)')
  union all select * from pg_temp.function_grants('private.dispatch_new_event()')
$$, 'HU-CUE-002 · nadie ejecuta las funciones del envío');
select results_eq($$ select schedule, command, username::text collate "default", active from cron.job where jobname = 'sweep_outbox' $$,
  $$ values ('*/5 * * * *', 'set local role system_jobs; select private.sweep_outbox()', 'postgres', true) $$,
  'HU-CUE-002 · el barrido corre cada 5 minutos como system_jobs');
select is_empty($$
  select r.rolname from pg_roles r where has_schema_privilege(r.oid, 'cron', 'usage')
    and r.rolname in ('anon', 'authenticated', 'service_role', 'api_writer', 'api_login',
      'system_jobs', 'outbox_dispatcher')
$$, 'HU-CUE-002 · ningún rol de la aplicación programa tareas');

-- 4. Envío al insertar. La base local puede tener eventos y dirección propios: aquí no cuentan.
delete from public.outbox;
delete from private.outbox_settings;
create temporary view requests as
  select convert_from(q.body, 'UTF8')::jsonb as body, q.headers, q.url
  from net.http_request_queue q where q.url = 'http://dispatch.test/outbox';

set local role api_writer;
select lives_ok($$ insert into public.outbox (event, payload) values ('without_url', '{}') $$,
  'HU-CUE-002 · sin dirección, el evento se guarda sin error');
reset role;
select results_eq($$ select attempts, last_attempt_at from public.outbox $$, $$ values (0, null::timestamptz) $$,
  'HU-CUE-002 · sin dirección, no se cuenta un intento');
update public.outbox set created_at = now() - interval '1 day';
select is(private.sweep_outbox(), 0::bigint, 'HU-CUE-002 · sin dirección, el barrido no toma eventos');
select is((select attempts from public.outbox), 0, 'HU-CUE-002 · ni gasta sus intentos');

select throws_ok($$ insert into private.outbox_settings (dispatch_url) values ('dispatch.test') $$, '23514', null,
  'HU-CUE-002 · una dirección mal escrita no se guarda');
insert into private.outbox_settings (dispatch_url) values ('http://dispatch.test/outbox');
select throws_ok($$ insert into private.outbox_settings (dispatch_url) values ('http://otra.test') $$, '23505', null,
  'HU-CUE-002 · hay una sola dirección');

set local role system_jobs;
select private.sweep_outbox() as swept \gset
reset role;
select is(:swept, 1, 'HU-CUE-002 · con dirección, el barrido envía lo que quedó sin intentar');
delete from public.outbox;
delete from net.http_request_queue where url = 'http://dispatch.test/outbox';

set local role api_writer;
insert into public.outbox (event, payload) values ('with_url', '{"email":"ana@example.test"}');
reset role;
select results_eq($$ select attempts, last_attempt_at from public.outbox $$, $$ values (1, now()) $$,
  'HU-CUE-002 · al insertar, queda anotado el primer intento');
select results_eq('select body, headers from requests', $$
  select jsonb_build_object('outbox_id', id, 'dispatch_nonce', encode(dispatch_nonce, 'hex')),
    '{"Content-Type":"application/json"}'::jsonb from public.outbox
$$, 'HU-CUE-002 · por pg_net viajan solo outbox_id y dispatch_nonce, sin Authorization');

-- 5. Barrido
delete from public.outbox;
delete from net.http_request_queue where url = 'http://dispatch.test/outbox';
insert into public.outbox (event, payload) select name, '{}' from unnest(array['first_early', 'first_due',
  'third_early', 'third_due', 'last_due', 'exhausted', 'sent', 'discarded']) name;
delete from net.http_request_queue where url = 'http://dispatch.test/outbox';
update public.outbox o set attempts = c.attempts, last_attempt_at = now() - c.waited,
  sent_at = c.sent_at, discard_reason = c.discard_reason, dispatch_nonce = '\x00'
from (values
  ('first_early', 1, interval '4 minutes 59 seconds', null::timestamptz, null),
  ('first_due', 1, interval '5 minutes', null, null),
  ('third_early', 3, interval '19 minutes 59 seconds', null, null),
  ('third_due', 3, interval '20 minutes', null, null),
  ('last_due', 9, interval '1280 minutes', null, null),
  ('exhausted', 10, interval '1 year', null, null),
  ('sent', 1, interval '1 year', now(), null),
  ('discarded', 1, interval '1 year', null, 'code_expired')
) c (event, attempts, waited, sent_at, discard_reason) where o.event = c.event;

set local role system_jobs;
select private.sweep_outbox() as swept \gset
reset role;
select is(:swept, 3, 'HU-CUE-002 · el barrido cuenta lo que pidió enviar');
select set_eq($$ select event, attempts from public.outbox where last_attempt_at = now() $$,
  $$ values ('first_due', 2), ('third_due', 4), ('last_due', 10) $$,
  'HU-CUE-002 · la espera se duplica, hay hasta 10 intentos y no toma enviados ni descartados');
select is_empty($$ select event from public.outbox
  where (last_attempt_at = now()) <> (octet_length(dispatch_nonce) = 32) $$,
  'HU-CUE-002 · cada reintento cambia el valor de un solo uso');
select set_eq('select body from requests', $$
  select jsonb_build_object('outbox_id', id, 'dispatch_nonce', encode(dispatch_nonce, 'hex'))
  from public.outbox where last_attempt_at = now()
$$, 'HU-CUE-002 · y manda el valor nuevo');
select is(private.sweep_outbox(), 0::bigint, 'HU-CUE-002 · un segundo barrido no repite los envíos');

-- 6. La función de envío cierra el evento
update public.outbox set payload = '{"email":"ana@example.test","sealedCode":"x"}' where event = 'last_due';
select throws_ok($$ update public.outbox set sent_at = now() where event = 'last_due' $$, '23514', null,
  'HU-CUE-002 · un evento enviado no conserva el código cifrado');
select throws_ok($$ update public.outbox set discard_reason = 'code_expired' where event = 'last_due' $$, '23514', null,
  'HU-CUE-002 · un evento descartado no conserva el código cifrado');
select lives_ok($$ update public.outbox set sent_at = now(), payload = payload - 'sealedCode' where event = 'last_due' $$,
  'HU-CUE-002 · al cerrarlo sin el código, se guarda');
set local role outbox_dispatcher;
update public.outbox set payload = '{}', sent_at = now(), dispatch_nonce = null where event = 'first_due';
update public.outbox set payload = '{}', discard_reason = 'code_expired', dispatch_nonce = null
  where event = 'third_due';
reset role;
select set_eq($$ select event, sent_at is not null, discard_reason from public.outbox where dispatch_nonce is null $$,
  $$ values ('first_due', true, null), ('third_due', false, 'code_expired') $$,
  'HU-CUE-002 · outbox_dispatcher cierra un evento, enviado o con su motivo');

select * from finish();
rollback;
