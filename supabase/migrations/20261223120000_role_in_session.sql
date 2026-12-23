-- El rol viaja en la sesión, con la herencia de admin a empleada y el segundo factor del personal.
-- La migración corre en una sola transacción.
-- squawk-ignore-file prefer-robust-stmts

set lock_timeout = '5s';
set statement_timeout = '60s';

-- 1. La tabla de roles: solo la lee el hook. Las sesiones llevan su rol en el token.
drop policy "own_role_read" on public.user_roles;
revoke select on public.user_roles from authenticated;

grant usage on schema public to supabase_auth_admin;
grant select on public.user_roles to supabase_auth_admin;
create policy "auth_hook_read" on public.user_roles
  for select to supabase_auth_admin using (true);

-- 2. Hook de Auth: pone el rol en cada token. Una cuenta sin fila queda sin el claim, no con null.
create function public.custom_access_token_hook(event jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_set(event, '{claims}', (event -> 'claims') - 'user_role' || coalesce(
    (select jsonb_build_object('user_role', r.role) from public.user_roles r
      where r.user_id = (event ->> 'user_id')::uuid),
    '{}'));
$$;
revoke execute on function public.custom_access_token_hook(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;

-- 3. Herencia: admin también es empleada. La misma regla vive en packages/domain.
-- En una política va como (select private.has_role('employee')): se evalúa una vez por consulta.
create function private.has_role(required text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(r.user_role = required or (r.user_role = 'admin' and required = 'employee'), false)
  from (select auth.jwt() ->> 'user_role' as user_role) r;
$$;
grant execute on function private.has_role(text) to anon, authenticated, api_writer;
-- Una política se evalúa con el rol de quien consulta: sin esto, toda lectura con has_role falla.
grant usage on schema private to anon, authenticated;

-- 4. Segundo factor del personal, en las tablas que faltaban
create policy "staff_requires_aal2" on public.outbox
  as restrictive to authenticated, api_writer
  using (((select auth.jwt()) ->> 'user_role') = 'client' or ((select auth.jwt()) ->> 'aal') = 'aal2');
create policy "staff_requires_aal2" on public.audit_log
  as restrictive to authenticated, api_writer
  using (((select auth.jwt()) ->> 'user_role') = 'client' or ((select auth.jwt()) ->> 'aal') = 'aal2');

-- 5. Rol de las tareas programadas: postgres solo lo toma con "set local role".
create role system_jobs nologin nobypassrls;
grant system_jobs to postgres with inherit false, set true;
