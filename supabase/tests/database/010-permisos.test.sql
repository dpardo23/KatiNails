-- Permisos y roles: se recorre el catálogo, así una tabla o función nueva que olvide revocar falla.
-- El esquema net queda fuera: lo abre pg_net a PUBLIC y postgres no lo puede cerrar.
begin;
select plan(19);

-- Objetos nuevos, como los crearía cualquier migración futura
create table public.probe_table (id bigint generated always as identity primary key);
create sequence public.probe_sequence;
create function public.probe_function() returns integer language sql as 'select 1';
create function private.probe_function() returns integer language sql as 'select 1';

select is_empty($$
  select r.name, p.name from unnest(array['anon', 'authenticated']) r (name),
    unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger', 'maintain']) p (name)
  where has_table_privilege(r.name, 'public.probe_table', p.name)
$$, 'HU-CUE-001 · una tabla nueva nace sin permisos para anon ni authenticated');
select is_empty($$
  select s.name, r.name, p.name from unnest(array['anon', 'authenticated']) r (name),
    unnest(array['public.probe_sequence', 'public.probe_table_id_seq']) s (name),
    unnest(array['usage', 'select', 'update']) p (name)
  where has_sequence_privilege(r.name, s.name, p.name)
$$, 'HU-CUE-001 · una secuencia nueva nace sin permisos para anon ni authenticated');
select is_empty($$
  select f.name, r.name from unnest(array['anon', 'authenticated', 'api_writer']) r (name),
    unnest(array['public.probe_function()', 'private.probe_function()']) f (name)
  where has_function_privilege(r.name, f.name, 'execute')
$$, 'HU-CUE-001 · una función nueva nace sin EXECUTE para PUBLIC, anon ni authenticated');

select isnt_empty($$
  select from pg_class where relnamespace = 'public'::regnamespace and relname = 'user_roles'
$$, 'HU-CUE-001 · el recorrido del catálogo encuentra las tablas de public');
select is_empty($$
  select c.oid::regclass, r.name, p.name
  from pg_class c, unnest(array['anon', 'authenticated']) r (name),
    unnest(array['insert', 'update', 'delete', 'truncate']) p (name)
  where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
    and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and (has_table_privilege(r.name, c.oid, p.name)
      or (p.name in ('insert', 'update') and has_any_column_privilege(r.name, c.oid, p.name)))
$$, 'HU-CUE-001 · ninguna tabla da escritura a anon ni authenticated');
select is_empty($$
  select c.oid::regclass from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and has_any_column_privilege('anon', c.oid, 'select')
$$, 'HU-CUE-001 · anon no lee ninguna tabla');
select is_empty($$
  select c.oid::regclass, p.name from pg_class c,
    unnest(array['select', 'insert', 'update', 'delete', 'truncate']) p (name)
  where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and c.relkind in ('r', 'p')
    and c.relname <> 'probe_table' and has_table_privilege('service_role', c.oid, p.name)
$$, 'HU-CUE-001 · service_role, que salta RLS, no entra a ninguna tabla');
select is_empty($$
  select p.oid::regprocedure, r.name
  from pg_proc p, unnest(array['anon', 'authenticated']) r (name)
  where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
    and p.prosecdef and has_function_privilege(r.name, p.oid, 'execute')
$$, 'HU-CUE-001 · ninguna función SECURITY DEFINER se ejecuta como PUBLIC, anon ni authenticated');
select is_empty($$
  select p.oid::regprocedure from pg_proc p
  where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prosecdef
    and not coalesce(p.proconfig @> array['search_path=""'], false)
$$, 'HU-CUE-001 · toda función SECURITY DEFINER fija un search_path vacío');
select is_empty($$
  select c.oid::regclass from pg_class c
  where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
    and c.relkind in ('r', 'p') and c.relname <> 'probe_table' and not c.relrowsecurity
$$, 'HU-CUE-001 · toda tabla tiene RLS activa');
select is_empty($$
  select tablename, policyname from pg_policies
  where schemaname in ('public', 'private') and 'public' = any (roles)
$$, 'HU-CUE-001 · toda política nombra su rol');
select is_empty($$
  select k.conrelid::regclass, k.conname from pg_constraint k
  where k.contype = 'f' and k.connamespace in ('public'::regnamespace, 'private'::regnamespace)
    and not exists (
      select from pg_index i where i.indrelid = k.conrelid and i.indpred is null
        and (i.indkey::smallint[])[0:cardinality(k.conkey) - 1] @> k.conkey)
$$, 'HU-CUE-001 · toda llave foránea tiene su índice');

select results_eq($$
  select rolname::text collate "default", rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole
  from pg_roles where rolname in ('api_login', 'api_writer') order by rolname
$$, $$ values
  ('api_login', true, false, false, false, false),
  ('api_writer', false, true, false, false, false)
$$, 'HU-CUE-001 · api_login solo se conecta y api_writer no salta RLS');
select results_eq($$
  select g.rolname::text collate "default", m.rolname::text collate "default", a.inherit_option, a.set_option, a.admin_option
  from pg_auth_members a join pg_roles g on g.oid = a.roleid join pg_roles m on m.oid = a.member
  where m.rolname in ('api_login', 'api_writer') order by m.rolname
$$, $$ values
  ('api_writer', 'api_login', false, true, false),
  ('authenticated', 'api_writer', true, true, false)
$$, 'HU-CUE-001 · api_login solo puede tomar api_writer, y api_writer solo hereda de authenticated');
-- Lista cerrada: un rol con conexión puede leer la cola de pg_net.
select is_empty($$
  select rolname from pg_roles where rolcanlogin and rolname not in (
    'api_login', 'outbox_dispatcher',
    'authenticator', 'pgbouncer', 'postgres', 'supabase_admin', 'supabase_auth_admin',
    'supabase_etl_admin', 'supabase_functions_admin', 'supabase_read_only_user',
    'supabase_replication_admin', 'supabase_storage_admin')
    -- La CLI crea cli_login_* para conectarse, con contraseña temporal.
    and rolname not like 'cli\_login\_%'
$$, 'HU-CUE-001 · los únicos roles propios con conexión son api_login y outbox_dispatcher');

-- Usan el esquema solo para que las políticas llamen a has_role.
select results_eq($$
  select r.name, p.oid::regprocedure::text
  from pg_proc p, unnest(array['anon', 'authenticated']) r (name)
  where p.pronamespace = 'private'::regnamespace and has_function_privilege(r.name, p.oid, 'execute')
  order by r.name
$$, $$ values ('anon', 'private.has_role(text)'), ('authenticated', 'private.has_role(text)') $$,
  'HU-GEN-001 · de private, anon y authenticated solo ejecutan has_role');
select is_empty($$
  select c.oid::regclass, r.name from pg_class c, unnest(array['anon', 'authenticated']) r (name)
  where c.relnamespace = 'private'::regnamespace and case
    when c.relkind = 'S' then has_sequence_privilege(r.name, c.oid, 'usage, select, update')
    when c.relkind in ('r', 'p', 'v', 'm', 'f') then
      has_table_privilege(r.name, c.oid, 'select, insert, update, delete, truncate, references, trigger, maintain')
      or has_any_column_privilege(r.name, c.oid, 'select, insert, update, references')
  end
$$, 'HU-GEN-001 · anon y authenticated no tocan ninguna tabla ni secuencia de private');
select is(
  (select e.extnamespace::regnamespace::text from pg_extension e where e.extname = 'pg_net'),
  'extensions', 'HU-CUE-001 · pg_net está en el esquema extensions');
select is_empty($$
  select p.oid::regprocedure from pg_proc p
  where p.prosrc ilike '%net.http\_%' and p.prosrc ilike '%vault.%'
    and p.pronamespace not in ('net'::regnamespace, 'vault'::regnamespace)
$$, 'HU-CUE-001 · ninguna función que llama a pg_net lee Vault');

select * from finish();
rollback;
