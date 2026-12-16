-- T-02 · Fase 0: permisos por rol, hook de Auth, esquema net y lecturas con los revoke.
begin;
select plan(26);
-- En Supabase, postgres no es superusuario: necesita ser miembro para SET ROLE (se deshace con el rollback).
grant api_writer to postgres;
-- pgTAP vive en extensions: api_writer lo necesita solo para esta prueba (se deshace con el rollback).
grant usage on schema extensions to api_writer;
grant execute on all functions in schema extensions to api_writer;

-- Usuarias de prueba.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000e', 'e@example.test')
on conflict do nothing;
insert into public.user_roles values
  ('00000000-0000-0000-0000-00000000000a', 'client'),
  ('00000000-0000-0000-0000-00000000000b', 'client'),
  ('00000000-0000-0000-0000-00000000000e', 'employee')
on conflict do nothing;
insert into public.spike_notes (owner_id, body, amount) values
  ('00000000-0000-0000-0000-00000000000a', 'de A', 210.10),
  ('00000000-0000-0000-0000-00000000000b', 'de B', 99.99);

-- Prueba 3: anon y authenticated no escriben en ninguna tabla de public.
select is_empty($$
  select table_name, privilege_type, grantee from information_schema.role_table_grants
  where table_schema = 'public' and grantee in ('anon', 'authenticated')
    and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
$$, 'anon y authenticated no tienen escritura en public');

select is_empty($$
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
$$, 'ninguna función de public se puede ejecutar como anon o authenticated');

select is(
  (select rolbypassrls from pg_roles where rolname = 'api_writer'), false, 'api_writer no tiene BYPASSRLS');
select is(
  (select rolinherit from pg_roles where rolname = 'api_login'), false, 'api_login es NOINHERIT');
select ok(pg_has_role('api_login', 'api_writer', 'member'), 'api_login puede hacer SET ROLE api_writer');
select ok(not pg_has_role('api_login', 'api_writer', 'usage'), 'api_login no hereda los permisos de api_writer');
select is_empty($$
  select table_name from information_schema.role_table_grants
  where grantee = 'backup_reader' and privilege_type <> 'SELECT'
$$, 'backup_reader solo tiene SELECT');

-- Prueba 11 (NO PASA): pg_net concede USAGE en net y todo sobre http_request_queue a PUBLIC,
-- y postgres no lo puede revocar. Estas comprobaciones documentan el estado real.
select ok(has_schema_privilege('api_login', 'net', 'usage'), 'api_login SÍ usa el esquema net (por PUBLIC)');
select ok(has_schema_privilege('api_writer', 'net', 'usage'), 'api_writer SÍ usa el esquema net (por PUBLIC)');
select ok(has_schema_privilege('backup_reader', 'net', 'usage'), 'backup_reader SÍ usa el esquema net (por PUBLIC)');
select ok(has_table_privilege('api_login', 'net.http_request_queue', 'select'), 'api_login SÍ lee la cola de pg_net, con sus encabezados');
select ok(not has_schema_privilege('backup_reader', 'vault', 'usage'), 'backup_reader no usa el esquema vault');

-- ADR-0065: nada secreto pasa por pg_net.
select is_empty($$
  select p.oid::regprocedure from pg_proc p
  where p.prosrc ilike '%net.http_%' and p.prosrc ilike '%vault.%'
    and p.pronamespace not in ('net'::regnamespace, 'vault'::regnamespace)
$$, 'ninguna función que llama a pg_net lee Vault');
select is_empty($$ select 1 from vault.secrets where name like 'outbox%' $$, 'no hay token del outbox en Vault');

-- Prueba 9: el hook pone el rol en los claims.
select is(
  public.custom_access_token_hook(jsonb_build_object(
    'user_id', '00000000-0000-0000-0000-00000000000e', 'claims', '{"role":"authenticated"}'::jsonb)) #>> '{claims,user_role}',
  'employee', 'el hook pone user_role = employee');
select ok(has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute'),
  'supabase_auth_admin ejecuta el hook');

-- Prueba 15: con los revoke, una clienta lee lo suyo y nada más.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","user_role":"client","aal":"aal1"}', true);
select results_eq($$ select body from public.spike_notes where body like 'de %' $$, $$ values ('de A') $$, 'la clienta A solo lee su nota');
select results_eq($$ select amount from public.spike_notes_view where body = 'de A' $$, $$ values ('210.10') $$, 'la vista entrega el monto como texto');
select results_eq($$ select role from public.user_roles $$, $$ values ('client') $$, 'la clienta lee su propio rol');

-- Prueba 3: escritura directa de la clienta falla.
select throws_ok($$ insert into public.spike_notes (body, amount) values ('x', 1) $$, '42501', null, 'insert directo falla');
select throws_ok($$ update public.spike_notes set body = 'x' $$, '42501', null, 'update directo falla');
select throws_ok($$ delete from public.spike_notes $$, '42501', null, 'delete directo falla');
select throws_ok($$ select public.spike_write('x') $$, '42501', null, 'RPC de escritura falla');

-- Personal con aal1 no lee nada de negocio (restrictiva aal2).
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated","user_role":"employee","aal":"aal1"}', true);
select is_empty($$ select 1 from public.spike_notes $$, 'empleada con aal1 no lee notas');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000000e","role":"authenticated","user_role":"employee","aal":"aal2"}', true);
select results_eq($$ select count(*)::int from public.spike_notes where body like 'de %' $$, $$ values (2) $$, 'empleada con aal2 lee todas');

-- api_writer escribe solo lo suyo.
reset role;
set local role api_writer;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","user_role":"client","aal":"aal1"}', true);
select throws_ok($$ insert into public.spike_notes (owner_id, body, amount) values ('00000000-0000-0000-0000-00000000000b', 'x', 1) $$,
  '42501', null, 'api_writer con claims de A no escribe filas de B');

select * from finish();
rollback;
