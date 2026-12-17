-- Spike T-03 en staging: lo mínimo para las pruebas 13, 14, 16 y 18 (estado probado en local).
-- No es una migración: lo carga preparar.ts y lo borra desmontar.sql.
create role api_writer nologin nobypassrls;
create role api_login login noinherit;
grant api_writer to api_login;
grant authenticated to api_writer;
grant usage on schema public to api_writer;

create schema private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, api_writer;

-- Roles y hook de Auth.
create table public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('client', 'employee', 'admin'))
);
alter table public.user_roles enable row level security;
revoke all on public.user_roles from anon, authenticated;

create function public.custom_access_token_hook(event jsonb)
returns jsonb language plpgsql stable set search_path = ''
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
create policy "auth_admin_reads_roles" on public.user_roles for select to supabase_auth_admin using (true);

create function private.has_role(wanted text)
returns boolean language sql stable set search_path = ''
as $$
  select case ((select auth.jwt()) ->> 'user_role')
    when 'admin' then wanted in ('admin', 'employee')
    when 'employee' then wanted = 'employee'
    when 'client' then wanted = 'client'
    else false
  end;
$$;
revoke execute on function private.has_role from public;
grant execute on function private.has_role to anon, authenticated, api_writer;

-- Tabla de negocio de prueba, con la política restrictiva de 2FA.
create table public.spike_notes (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null,
  amount numeric(12, 2) not null
);
alter table public.spike_notes enable row level security;
revoke all on public.spike_notes from anon, authenticated;
grant select on public.spike_notes to authenticated;
grant select, insert on public.spike_notes to api_writer;
create policy "owner_reads" on public.spike_notes for select to authenticated, api_writer
  using (owner_id = (select auth.uid()) or (select private.has_role('employee')));
create policy "writer_inserts_own" on public.spike_notes for insert to api_writer
  with check (owner_id = (select auth.uid()));
create policy "staff_requires_aal2" on public.spike_notes as restrictive to authenticated, api_writer
  using (((select auth.jwt()) ->> 'user_role') = 'client' or ((select auth.jwt()) ->> 'aal') = 'aal2');
create view public.spike_notes_view with (security_invoker = true) as
  select id, owner_id, body, amount::text as amount from public.spike_notes;
revoke all on public.spike_notes_view from anon, authenticated;
grant select on public.spike_notes_view to authenticated;

-- Llaves de idempotencia (migración 20261217005056).
create table private.command_idempotency (
  user_id uuid not null references auth.users (id) on delete cascade,
  key uuid not null,
  command text not null,
  request_hash text not null,
  status text not null check (status in ('in_progress', 'done', 'failed')),
  attempt uuid not null default gen_random_uuid(),
  response jsonb,
  response_status int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table private.command_idempotency enable row level security;
revoke all on private.command_idempotency from public, anon, authenticated;
grant select, insert, update on private.command_idempotency to api_writer;
create policy "writer_reads_own_keys" on private.command_idempotency for select to api_writer
  using (user_id = (select auth.uid()));
create policy "writer_inserts_own_keys" on private.command_idempotency for insert to api_writer
  with check (user_id = (select auth.uid()));
create policy "writer_updates_own_keys" on private.command_idempotency for update to api_writer
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
