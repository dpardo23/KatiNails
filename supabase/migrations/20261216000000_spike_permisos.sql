-- Spike T-02 (Fase 0): roles, permisos por defecto, hook de Auth, outbox y dinero.
-- Solo para probar el diseño; esta rama no se fusiona.

-- 1. Permisos por defecto: anon y authenticated no reciben nada que no se conceda a mano.
revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

-- 2. Roles propios. Las contraseñas de los roles LOGIN nunca van en una migración.
create role api_writer nologin nobypassrls;
create role api_login login noinherit;
grant api_writer to api_login;
create role system_jobs nologin nobypassrls;
create role backup_reader login bypassrls;
create role backup_reporter login nobypassrls;

grant usage on schema public to api_writer, system_jobs;
-- auth.uid() y auth.jwt() viven en el esquema auth.
grant usage on schema auth to api_writer;
grant execute on function auth.uid() to api_writer;
grant execute on function auth.jwt() to api_writer;

-- 3. Esquema privado para las funciones auxiliares de RLS.
create schema private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, api_writer;

-- 4. Tabla de roles y hook.
create table public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('client', 'employee', 'admin', 'backup'))
);
alter table public.user_roles enable row level security;

create function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  claims jsonb := event -> 'claims';
  found_role text;
begin
  select ur.role into found_role from public.user_roles ur where ur.user_id = (event ->> 'user_id')::uuid;
  claims := jsonb_set(claims, '{user_role}', coalesce(to_jsonb(found_role), 'null'::jsonb));
  return jsonb_set(event, '{claims}', claims);
end;
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook from authenticated, anon, public;
grant select on table public.user_roles to supabase_auth_admin;
create policy "auth_admin_reads_roles" on public.user_roles as permissive for select to supabase_auth_admin using (true);
create policy "user_reads_own_role" on public.user_roles for select to authenticated using (user_id = (select auth.uid()));
grant select on table public.user_roles to authenticated;

create function private.has_role(wanted text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case (select auth.jwt() ->> 'user_role')
    when 'admin' then wanted in ('admin', 'employee')
    when 'employee' then wanted = 'employee'
    when 'client' then wanted = 'client'
    else false
  end;
$$;
revoke execute on function private.has_role from public;
grant execute on function private.has_role to anon, authenticated, api_writer;

-- 5. Tabla de negocio de prueba, con dinero.
create table public.spike_notes (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users (id),
  body text not null,
  amount numeric(12, 2) not null
);
alter table public.spike_notes enable row level security;
grant select on public.spike_notes to authenticated;
grant select, insert, update on public.spike_notes to api_writer;

create policy "owner_reads" on public.spike_notes for select to authenticated
  using (owner_id = (select auth.uid()) or (select private.has_role('employee')));
create policy "writer_reads" on public.spike_notes for select to api_writer
  using (owner_id = (select auth.uid()) or (select private.has_role('employee')));
create policy "writer_inserts_own" on public.spike_notes for insert to api_writer
  with check (owner_id = (select auth.uid()));
create policy "writer_updates_own" on public.spike_notes for update to api_writer
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "staff_requires_aal2" on public.spike_notes as restrictive to authenticated, api_writer
  using ((select auth.jwt() ->> 'user_role') = 'client' or (select auth.jwt() ->> 'aal') = 'aal2');

-- Vista con el monto como texto, para supabase-js.
create view public.spike_notes_view with (security_invoker = true) as
  select id, owner_id, body, amount::text as amount from public.spike_notes;
grant select on public.spike_notes_view to authenticated;

-- RPC de escritura que no debe quedar expuesta.
create function public.spike_write(note text)
returns void
language sql
as $$ insert into public.spike_notes (body, amount) values (note, 0); $$;
revoke execute on function public.spike_write from public, anon, authenticated;

-- 6. Outbox con pg_net y Vault.
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table public.outbox (
  id bigint generated always as identity primary key,
  event text not null,
  payload jsonb not null,
  attempts int not null default 0,
  sent_at timestamptz,
  last_request_id bigint,
  created_at timestamptz not null default now()
);
alter table public.outbox enable row level security;
grant insert on public.outbox to api_writer;
grant usage on sequence public.outbox_id_seq to api_writer;
create policy "writer_inserts_outbox" on public.outbox for insert to api_writer with check (true);
grant select, update on public.outbox to system_jobs;
create policy "jobs_manage_outbox" on public.outbox for all to system_jobs using (true) with check (true);

create function private.dispatch_outbox(outbox_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text;
  url text;
  request_id bigint;
begin
  select decrypted_secret into token from vault.decrypted_secrets where name = 'outbox_dispatch_token';
  select decrypted_secret into url from vault.decrypted_secrets where name = 'outbox_dispatch_url';
  select net.http_post(
    url := url,
    body := jsonb_build_object('outbox_id', outbox_id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || token)
  ) into request_id;
  update public.outbox set attempts = attempts + 1, last_request_id = request_id where id = outbox_id;
  return request_id;
end;
$$;
revoke execute on function private.dispatch_outbox from public, anon, authenticated, api_writer;

create function private.outbox_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.dispatch_outbox(new.id);
  return null;
end;
$$;
revoke execute on function private.outbox_after_insert from public, anon, authenticated, api_writer;
create trigger outbox_dispatch after insert on public.outbox for each row execute function private.outbox_after_insert();

-- Barrido: reenvía lo no confirmado, con espera creciente.
create function private.outbox_sweep()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  pending record;
  total int := 0;
begin
  for pending in
    select id from public.outbox
    where sent_at is null and attempts < 10
      and created_at < now() - make_interval(mins => least(power(2, attempts)::int, 60))
  loop
    perform private.dispatch_outbox(pending.id);
    total := total + 1;
  end loop;
  return total;
end;
$$;
revoke execute on function private.outbox_sweep from public, anon, authenticated, api_writer;
grant usage on schema private to system_jobs;
grant execute on function private.outbox_sweep to system_jobs;

select cron.schedule('outbox-sweep', '*/5 * * * *', $$ begin; set local role system_jobs; select private.outbox_sweep(); commit; $$);

-- 7. Rol de respaldo: solo lectura, sin el esquema net.
grant usage on schema public, auth, storage to backup_reader;
grant select on all tables in schema public, auth, storage to backup_reader;
revoke all on schema net from backup_reader, api_login, api_writer;
