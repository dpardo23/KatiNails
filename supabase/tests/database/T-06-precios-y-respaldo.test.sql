-- T-06 · Fase 0: vistas públicas de precios (prueba 38) y rol backup_reporter (prueba 39).
begin;
select plan(46);

insert into public.services (name, price, cost, internal_notes, active) values
  ('Manicura', 80.00, 20.00, 'nota interna', true),
  ('Servicio viejo', 50.00, 10.00, null, false);
insert into public.addons (name, price, cost, active) values ('Diseño', 15.50, 3.00, true), ('Viejo', 5.00, 1.00, false);
insert into public.membership_plans (name, price, sessions, internal_notes, active) values
  ('Plan mensual', 300.00, 4, 'interno', true), ('Plan viejo', 100.00, 1, null, false);
insert into public.gift_packages (name, price, internal_notes, active) values
  ('Paquete regalo', 210.10, 'interno', true), ('Paquete viejo', 99.99, null, false);
insert into public.client_profiles (full_name, phone) values ('Ana', '+59170000000');
insert into public.backup_runs (started_at, succeeded, duration_seconds) values (now(), true, 42);

-- Prueba 38: lo que anon tiene concedido, visto desde el catálogo de permisos.
select set_eq($$
  select table_name::text from information_schema.role_table_grants
  where grantee = 'anon' and table_schema = 'public'
$$, array['site_services', 'site_addons', 'site_membership_plans', 'site_gift_packages'],
  'anon solo tiene permiso de tabla sobre las 4 vistas');
select set_eq($$
  select table_name || '.' || column_name from information_schema.column_privileges
  where grantee = 'anon' and table_schema = 'public'
    and table_name not like 'site\_%'
$$, array[
  'services.id', 'services.name', 'services.price', 'services.active',
  'addons.id', 'addons.name', 'addons.price', 'addons.active',
  'membership_plans.id', 'membership_plans.name', 'membership_plans.price', 'membership_plans.sessions',
  'membership_plans.active',
  'gift_packages.id', 'gift_packages.name', 'gift_packages.price', 'gift_packages.active'],
  'en las tablas, anon solo tiene las columnas que se muestran');
select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'v' and c.relname like 'site\_%'
    and not coalesce(c.reloptions @> array['security_invoker=true'], false)
$$, 'las vistas del sitio usan security_invoker');
select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
    and c.relname in ('services', 'addons', 'membership_plans', 'gift_packages', 'client_profiles', 'backup_runs')
$$, 'las 6 tablas tienen RLS activado');
select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('services', 'addons', 'membership_plans', 'gift_packages', 'client_profiles', 'backup_runs',
      'site_services', 'site_addons', 'site_membership_plans', 'site_gift_packages')
    and (has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_any_column_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'))
$$, 'authenticated no tiene ningún permiso en las tablas ni en las vistas');

set local role anon;
select results_eq($$ select name, price from public.site_services $$, $$ values ('Manicura'::text, '80.00'::text) $$,
  'site_services: solo activos, monto como texto');
select results_eq($$ select name, price from public.site_addons $$, $$ values ('Diseño'::text, '15.50'::text) $$,
  'site_addons: solo activos, monto como texto');
select results_eq($$ select name, price, sessions from public.site_membership_plans $$,
  $$ values ('Plan mensual'::text, '300.00'::text, 4::bigint) $$, 'site_membership_plans: solo activos, monto como texto');
select results_eq($$ select name, price from public.site_gift_packages $$, $$ values ('Paquete regalo'::text, '210.10'::text) $$,
  'site_gift_packages: solo activos, monto como texto');
select is(pg_typeof(price)::text, 'text', 'el monto de la vista es texto') from public.site_services;

-- Directo a la tabla: solo filas activas y nunca las columnas internas.
select results_eq($$ select count(*)::int from public.services $$, $$ values (1) $$, 'anon en la tabla solo ve la fila activa');
select throws_ok($$ select cost from public.services $$, '42501', null, 'anon no lee services.cost');
select throws_ok($$ select internal_notes from public.services $$, '42501', null, 'anon no lee services.internal_notes');
select throws_ok($$ select cost from public.addons $$, '42501', null, 'anon no lee addons.cost');
select throws_ok($$ select internal_notes from public.membership_plans $$, '42501', null, 'anon no lee membership_plans.internal_notes');
select throws_ok($$ select internal_notes from public.gift_packages $$, '42501', null, 'anon no lee gift_packages.internal_notes');
select throws_ok($$ select * from public.services $$, '42501', null, 'anon no puede hacer select * en services');
select throws_ok($$ select * from public.client_profiles $$, '42501', null, 'anon no lee client_profiles');
select throws_ok($$ select * from public.backup_runs $$, '42501', null, 'anon no lee backup_runs');
select throws_ok($$ insert into public.services (name, price) values ('x', 1) $$, '42501', null, 'anon no escribe en services');
select throws_ok($$ update public.site_services set name = 'x' $$, '42501', null, 'anon no escribe por la vista');
reset role;

-- authenticated tampoco recibe nada de esta prueba (sus lecturas llegan con cada historia).
set local role authenticated;
select throws_ok($$ select * from public.site_services $$, '42501', null, 'authenticated no tiene la vista del sitio');
reset role;

-- Prueba 39: backup_reporter.
select is((select rolbypassrls from pg_roles where rolname = 'backup_reporter'), false, 'backup_reporter no tiene BYPASSRLS');
select is((select rolcanlogin from pg_roles where rolname = 'backup_reporter'), true, 'backup_reporter es LOGIN');
select is((select rolinherit from pg_roles where rolname = 'backup_reporter'), false, 'backup_reporter es NOINHERIT');
select is((select rolsuper from pg_roles where rolname = 'backup_reporter'), false, 'backup_reporter no es superusuario');
select is((select rolcreaterole from pg_roles where rolname = 'backup_reporter'), false, 'backup_reporter no crea roles');
select is((select rolcreatedb from pg_roles where rolname = 'backup_reporter'), false, 'backup_reporter no crea bases');
select is((select rolreplication from pg_roles where rolname = 'backup_reporter'), false, 'backup_reporter no replica');
select is((select rolconnlimit from pg_roles where rolname = 'backup_reporter'), 2, 'backup_reporter abre a lo sumo 2 conexiones');
select ok((select 'statement_timeout=10s' = any(rolconfig) from pg_roles where rolname = 'backup_reporter'),
  'las consultas de backup_reporter se cortan a los 10 s');
-- Permisos efectivos, incluidos los que llegan por PUBLIC (noinherit no los quita).
-- Fuera de la cuenta: los esquemas internos pg_* y el esquema net, que pg_net abre a PUBLIC
-- (riesgo conocido que se resuelve aparte, no desde este rol).
select set_eq($$
  select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'v', 'm', 'p', 'f')
    and n.nspname !~ '^pg_' and n.nspname not in ('information_schema', 'net')
    and has_schema_privilege('backup_reporter', n.oid, 'USAGE')
    and (has_table_privilege('backup_reporter', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_any_column_privilege('backup_reporter', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'))
$$, array['public.backup_runs'], 'backup_reporter solo alcanza backup_runs, contando lo que llega por PUBLIC');
select is_empty($$
  select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname !~ '^pg_' and n.nspname not in ('information_schema', 'net')
    and has_schema_privilege('backup_reporter', n.oid, 'USAGE')
    and has_function_privilege('backup_reporter', p.oid, 'EXECUTE')
$$, 'backup_reporter no puede ejecutar funciones (fuera de pg_* y net)');
select set_eq($$
  select table_name || '.' || column_name || ' ' || privilege_type from information_schema.column_privileges
  where grantee = 'backup_reporter'
$$, array['backup_runs.started_at INSERT', 'backup_runs.succeeded INSERT', 'backup_runs.duration_seconds INSERT'],
  'backup_reporter solo inserta las 3 columnas de backup_runs');
select is_empty($$ select r.rolname from pg_auth_members m join pg_roles r on r.oid = m.roleid
  where m.member = 'backup_reporter'::regrole $$, 'backup_reporter no es miembro de ningún rol');

-- En Supabase, postgres no es superusuario: necesita ser miembro para SET ROLE (se deshace con el rollback).
grant backup_reporter to postgres;
-- pgTAP vive en extensions: el rol lo necesita solo para esta prueba (se deshace con el rollback).
grant usage on schema extensions to backup_reporter;
grant execute on all functions in schema extensions to backup_reporter;
set local role backup_reporter;
select lives_ok($$ insert into public.backup_runs (started_at, succeeded, duration_seconds) values (now(), false, 7) $$,
  'backup_reporter inserta su resultado');
select throws_ok($$ insert into public.backup_runs (started_at, succeeded, duration_seconds, created_at)
  values (now(), true, 1, now()) $$, '42501', null, 'no elige created_at');
select throws_ok($$ select * from public.backup_runs $$, '42501', null, 'no lee backup_runs');
select throws_ok($$ insert into public.backup_runs (started_at, succeeded, duration_seconds) values (now(), true, 1)
  returning id $$, '42501', null, 'no lee ni con returning');
select throws_ok($$ update public.backup_runs set succeeded = true $$, '42501', null, 'no cambia backup_runs');
select throws_ok($$ delete from public.backup_runs $$, '42501', null, 'no borra backup_runs');
select throws_ok($$ select * from public.services $$, '42501', null, 'no lee el catálogo');
select throws_ok($$ select * from public.client_profiles $$, '42501', null, 'no lee datos de clientas');
select throws_ok($$ select * from auth.users $$, '42501', null, 'no lee auth.users');
select throws_ok($$ create table public.x (id int) $$, '42501', null, 'no crea tablas en public');
reset role;

select results_eq($$ select count(*)::int from public.backup_runs where duration_seconds = 7 and not succeeded $$,
  $$ values (1) $$, 'la fila del reporter quedó guardada');

select * from finish();
rollback;
