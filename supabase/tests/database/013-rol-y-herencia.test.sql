-- Rol único y herencia: quién lee y pone el rol, qué responde has_role y el segundo factor del personal.
-- cspell:ignore aclitem aclexplode attacl attname attrelid classid deptype nspname numscans pkey
-- cspell:ignore polcmd polname polpermissive polqual polrelid polroles polwithcheck proacl proname
-- cspell:ignore proowner regrole relacl relowner setof superadmin
begin;
select plan(61);
-- postgres no es superusuario: necesita ser miembro para tomar el rol (se deshace con el rollback).
grant api_writer to postgres;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'lucia@example.test'),
  ('00000000-0000-4000-8000-00000000000b', 'sin-rol@example.test'),
  ('00000000-0000-4000-8000-00000000000c', 'nueva@example.test');
insert into public.user_roles (user_id, role) values ('00000000-0000-4000-8000-00000000000a', 'client');

create function pg_temp.act_as(user_role text, aal text)
returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object(
    'sub', '00000000-0000-4000-8000-00000000000a', 'role', 'authenticated',
    'user_role', user_role, 'aal', aal))::text, true)
$$;
grant execute on function pg_temp.act_as to public;
create function pg_temp.has_role_as(user_role text, required text)
returns boolean language plpgsql as $$
begin
  perform pg_temp.act_as(user_role, 'aal2');
  return private.has_role(required);
end;
$$;
grant execute on function pg_temp.has_role_as to public;

-- Quién recibió un permiso sobre un objeto, sin contar a su dueño. Vacío: PUBLIC.
create function pg_temp.grants(acl aclitem[], owner oid)
returns table (grantee text, privilege text) language sql as $$
  select coalesce(r.rolname::text, 'PUBLIC'), a.privilege_type
  from aclexplode(acl) a left join pg_roles r on r.oid = a.grantee
  where a.grantee <> owner
$$;

-- 1. Un solo rol por cuenta, y solo los conocidos
select throws_ok($$ insert into public.user_roles (user_id, role)
  values ('00000000-0000-4000-8000-00000000000a', 'employee') $$,
  '23505', 'duplicate key value violates unique constraint "user_roles_pkey"',
  'HU-GEN-001 · Un solo rol por cuenta');

create function pg_temp.save_role(role text) returns text language plpgsql as $$
begin
  insert into public.user_roles (user_id, role) values ('00000000-0000-4000-8000-00000000000c', role);
  delete from public.user_roles where user_id = '00000000-0000-4000-8000-00000000000c';
  return 'se guarda';
exception when check_violation then
  return 'rechazado';
end;
$$;
select is(pg_temp.save_role(c.role), c.result, format('HU-GEN-001 · Solo roles conocidos: "%s" %s', c.role, c.result))
from (values ('client', 'se guarda'), ('employee', 'se guarda'), ('admin', 'se guarda'),
  ('backup', 'se guarda'), ('superadmin', 'rechazado'), ('Admin', 'rechazado')) c (role, result);

-- 2. Permisos de la tabla de roles: la lista completa, así un permiso de más también falla
select set_eq($$
  select g.grantee, g.privilege, null::text from pg_class c, pg_temp.grants(c.relacl, c.relowner) g
  where c.oid = 'public.user_roles'::regclass
  union all
  select g.grantee, g.privilege, a.attname::text
  from pg_class c join pg_attribute a on a.attrelid = c.oid, pg_temp.grants(a.attacl, c.relowner) g
  where c.oid = 'public.user_roles'::regclass
$$, $$ values
  ('supabase_auth_admin', 'SELECT', null),
  ('api_writer', 'INSERT', 'user_id'),
  ('api_writer', 'INSERT', 'role')
$$, 'HU-GEN-001 · Permisos de la tabla de roles: Auth solo lee y solo la API inserta');
select policies_are('public', 'user_roles',
  array['auth_hook_read', 'own_client_role_insert', 'staff_requires_aal2'],
  'HU-GEN-001 · Permisos de la tabla de roles: ninguna política para otras personas');
select policy_roles_are('public', 'user_roles', 'auth_hook_read', array['supabase_auth_admin'],
  'HU-GEN-001 · Permisos de la tabla de roles: solo Auth tiene política de lectura');
select throws_ok(
  format('set local role %I; %s', r, command), '42501', null,
  format('HU-GEN-001 · Permisos de la tabla de roles: %s no puede %s', r, split_part(command, ' ', 1)))
from unnest(array['anon', 'authenticated']) r, unnest(array[
  'select 1 from public.user_roles',
  $$insert into public.user_roles values ('00000000-0000-4000-8000-00000000000b', 'admin')$$,
  $$update public.user_roles set role = 'admin'$$,
  'delete from public.user_roles']) command;
reset role;

-- 3. Hook de Auth
select set_eq($$
  select g.grantee, g.privilege from pg_proc p, pg_temp.grants(p.proacl, p.proowner) g
  where p.oid = 'public.custom_access_token_hook(jsonb)'::regprocedure
$$, $$ values ('supabase_auth_admin', 'EXECUTE') $$,
  'HU-GEN-001 · Permisos del hook: solo lo ejecuta Auth');
select isnt_definer('public', 'custom_access_token_hook', array['jsonb'],
  'HU-GEN-001 · Permisos del hook: no es SECURITY DEFINER');
select ok((select proconfig @> array['search_path=""'] from pg_proc
  where oid = 'public.custom_access_token_hook(jsonb)'::regprocedure),
  'HU-GEN-001 · Permisos del hook: fija un search_path vacío');

create function pg_temp.sign_in(user_id text, claims jsonb) returns jsonb language sql as $$
  select public.custom_access_token_hook(jsonb_build_object(
    'user_id', user_id, 'authentication_method', 'password', 'claims', claims))
$$;
select is(
  pg_temp.sign_in('00000000-0000-4000-8000-00000000000a', '{"aal":"aal1","user_role":"admin"}'),
  '{"user_id":"00000000-0000-4000-8000-00000000000a","authentication_method":"password",
    "claims":{"aal":"aal1","user_role":"client"}}'::jsonb,
  'HU-GEN-001 · El hook pone el rol de la tabla y no cambia nada más');
select is(
  pg_temp.sign_in('00000000-0000-4000-8000-00000000000b', '{"aal":"aal1","user_role":"admin"}') -> 'claims',
  '{"aal":"aal1"}'::jsonb,
  'HU-GEN-001 · Sin fila, el token queda sin el claim, aunque ya viniera uno');

-- Lo que de verdad ejecutó el hook: recorridos de esta transacción antes y después de una llamada.
create temporary view role_scans as select
  pg_stat_get_xact_numscans('public.user_roles'::regclass) as full_scans,
  pg_stat_get_xact_numscans('public.user_roles_pkey'::regclass) as key_searches;
create temporary table scans_before as select * from role_scans;
do $$ begin
  perform pg_temp.sign_in('00000000-0000-4000-8000-00000000000a', '{}');
end $$;
select results_eq($$
  select a.full_scans - b.full_scans, a.key_searches - b.key_searches from role_scans a, scans_before b
$$, $$ values (0::bigint, 1::bigint) $$,
  'HU-GEN-001 · Hook rápido: una sola búsqueda, por el índice de la clave primaria');

-- 4. Función de herencia
select results_eq($$
  select n.nspname::text collate "default", p.prosecdef, p.proconfig @> array['search_path=""']
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname = 'has_role'
    and n.nspname !~ '^pg_' and not exists (
      select from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
$$, $$ values ('private', false, true) $$,
  'HU-GEN-001 · Función de herencia fuera del esquema expuesto: solo existe en private');
select set_eq($$
  select g.grantee, g.privilege from pg_proc p, pg_temp.grants(p.proacl, p.proowner) g
  where p.oid = 'private.has_role(text)'::regprocedure
$$, $$ values ('anon', 'EXECUTE'), ('authenticated', 'EXECUTE'), ('api_writer', 'EXECUTE') $$,
  'HU-GEN-001 · Función de herencia fuera del esquema expuesto: solo la ejecutan tres roles');

set local role authenticated;
select is(pg_temp.has_role_as(c.role, c.required), c.answer,
  format('HU-GEN-001 · Herencia en la función de la base: %s pide %s',
    coalesce(c.role, 'sin rol'), coalesce(c.required, 'null')))
from (values
  ('client', 'client', true), ('client', 'employee', false), ('client', 'admin', false),
  ('employee', 'employee', true), ('employee', 'admin', false), ('employee', 'client', false),
  ('admin', 'admin', true), ('admin', 'employee', true), ('admin', 'client', false),
  ('backup', 'employee', false), ('backup', 'admin', false), ('backup', 'client', false),
  (null, 'client', false), (null, 'employee', false), ('admin', null, false), (null, null, false)
) c (role, required, answer);
select set_config('request.jwt.claims', '', true);
set local role anon;
select is(private.has_role('client'), false, 'HU-GEN-001 · has_role responde no a una visita sin sesión');
set local role api_writer;
select is(pg_temp.has_role_as('admin', 'employee'), true, 'HU-GEN-001 · has_role responde también a la API');
reset role;

-- 5. Tablas de prueba: una pide "employee" y otra "client"
create table public.probe_staff (id integer primary key);
create table public.probe_clients (id integer primary key);
insert into public.probe_staff values (1), (2);
insert into public.probe_clients values (1), (2);
alter table public.probe_staff enable row level security;
alter table public.probe_clients enable row level security;
grant select on public.probe_staff, public.probe_clients to authenticated;
create policy "staff_read" on public.probe_staff
  for select to authenticated using ((select private.has_role('employee')));
create policy "clients_read" on public.probe_clients
  for select to authenticated using ((select private.has_role('client')));

-- Las tablas de public sin la política correcta: nombre, tipo, comando, roles y condición.
create function pg_temp.tables_without_second_factor() returns setof text language sql as $$
  select c.relname::text from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not (
    c.relrowsecurity and exists (
      select from pg_policy p
      where p.polrelid = c.oid and p.polname = 'staff_requires_aal2'
        and not p.polpermissive and p.polcmd = '*'
        and p.polroles @> array['authenticated'::regrole::oid, 'api_writer'::regrole::oid]
        and p.polroles <@ array['authenticated'::regrole::oid, 'api_writer'::regrole::oid]
        and pg_get_expr(p.polqual, p.polrelid) = '(((( SELECT auth.jwt() AS jwt) ->> ''user_role''::text) = ''client''::text) OR ((( SELECT auth.jwt() AS jwt) ->> ''aal''::text) = ''aal2''::text))'
        -- Sin condición propia de escritura, vale la de lectura. Solo el outbox tiene una: sin sesión,
        -- acepta el evento que pide el código para recuperar la contraseña (HU-CUE-006).
        and pg_get_expr(p.polwithcheck, p.polrelid) is not distinct from case c.relname when 'outbox' then
          '(((( SELECT auth.jwt() AS jwt) ->> ''user_role''::text) = ''client''::text) OR ((( SELECT auth.jwt() AS jwt) ->> ''aal''::text) = ''aal2''::text) OR ((( SELECT auth.uid() AS uid) IS NULL) AND (event = ''password_reset_requested''::text)))' end))
$$;
select set_eq('select pg_temp.tables_without_second_factor()', array['probe_staff', 'probe_clients'],
  'HU-GEN-001 · Personal con aal2 en cada tabla de negocio: solo faltan las dos tablas nuevas de prueba');

create function pg_temp.add_policy(kind text, command text, roles text, condition text)
returns boolean language plpgsql set client_min_messages = warning as $$
begin
  execute 'drop policy if exists "staff_requires_aal2" on public.probe_staff';
  execute format('create policy "staff_requires_aal2" on public.probe_staff as %s for %s to %s %s',
    kind, command, roles, condition);
  return 'probe_staff' in (select pg_temp.tables_without_second_factor());
end;
$$;
create temporary table policy_condition (sql text);
insert into policy_condition values ($$using (((select auth.jwt()) ->> 'user_role') = 'client'
  or ((select auth.jwt()) ->> 'aal') = 'aal2')$$);
select is(pg_temp.add_policy(c.kind, c.command, c.roles, coalesce(c.condition, p.sql)), true,
  'HU-GEN-001 · Personal con aal2 en cada tabla de negocio: detecta una política ' || c.mistake)
from policy_condition p, (values
  ('permisiva', 'permissive', 'all', 'authenticated, api_writer', null),
  ('solo de lectura', 'restrictive', 'select', 'authenticated, api_writer', null),
  ('sin la API', 'restrictive', 'all', 'authenticated', null),
  ('que deja pasar todo', 'restrictive', 'all', 'authenticated, api_writer', 'using (true)'),
  ('que no revisa lo que se escribe', 'restrictive', 'all', 'authenticated, api_writer',
    $$using (((select auth.jwt()) ->> 'user_role') = 'client'
      or ((select auth.jwt()) ->> 'aal') = 'aal2') with check (true)$$)
) c (mistake, kind, command, roles, condition);
select is(pg_temp.add_policy('restrictive', 'all', 'authenticated, api_writer', p.sql), false,
  'HU-GEN-001 · Personal con aal2 en cada tabla de negocio: acepta la política correcta')
from policy_condition p;

create function pg_temp.count_as(user_role text, aal text, table_name text)
returns bigint language plpgsql as $$
declare
  total bigint;
begin
  perform pg_temp.act_as(user_role, aal);
  execute format('select count(*) from public.%I', table_name) into total;
  return total;
end;
$$;
grant execute on function pg_temp.count_as to public;
set local role authenticated;
select is(pg_temp.count_as(c.role, c.aal, c.table_name), c.total, 'HU-GEN-001 · ' || c.title)
from (values
  ('admin', 'aal2', 'probe_staff', 2::bigint, 'La admin pasa una política de empleada: ve las filas'),
  ('client', 'aal1', 'probe_staff', 0, 'La admin pasa una política de empleada: Lucía no ve ninguna'),
  ('admin', 'aal1', 'probe_staff', 0, 'La admin sin segundo factor tampoco ve ninguna'),
  ('employee', 'aal1', 'probe_staff', 0, 'Empleada con aal1 en la base: no ve ninguna fila'),
  ('employee', 'aal2', 'probe_staff', 2, 'Empleada con aal2 en la base: ve las filas'),
  ('client', 'aal1', 'probe_clients', 2, 'Los revoke no rompen las lecturas permitidas: Lucía lee')
) c (role, aal, table_name, total, title);

-- La misma barrera al escribir con la API
set local role api_writer;
select pg_temp.act_as('employee', 'aal1');
select throws_ok($$ insert into public.outbox (event, payload) values ('x', '{}') $$,
  '42501', 'new row violates row-level security policy "staff_requires_aal2" for table "outbox"',
  'HU-GEN-001 · el personal con aal1 tampoco escribe por la API');
select pg_temp.act_as('employee', 'aal2');
select lives_ok($$ insert into public.outbox (event, payload) values ('x', '{}') $$,
  'HU-GEN-001 · el personal con aal2 sí escribe por la API');
reset role;

-- 6. Rol de las tareas programadas
select results_eq($$
  select rolcanlogin, rolbypassrls, rolsuper, rolcreaterole from pg_roles where rolname = 'system_jobs'
$$, $$ values (false, false, false, false) $$, 'HU-GEN-001 · system_jobs no se conecta ni salta RLS');
select results_eq($$
  select r.rolname::text collate "default", pg_has_role(r.rolname, 'system_jobs', 'set'),
    pg_has_role(r.rolname, 'system_jobs', 'usage')
  from pg_roles r where not r.rolsuper and r.rolname <> 'system_jobs'
    and pg_has_role(r.rolname, 'system_jobs', 'member')
$$, $$ values ('postgres', true, false) $$,
  'HU-GEN-001 · solo postgres toma system_jobs, y no hereda sus permisos');

select * from finish();
rollback;
