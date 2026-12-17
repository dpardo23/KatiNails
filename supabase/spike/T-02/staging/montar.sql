-- Spike T-02 en staging: estado final probado en local (sin hook ni tabla de roles: la 9 ya pasó).
-- No es una migración: se carga con un script y se borra con desmontar.sql.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create role api_writer nologin nobypassrls;
create role api_login login noinherit;
grant api_writer to api_login;
grant authenticated to api_writer;
create role system_jobs nologin nobypassrls;
grant system_jobs to postgres with inherit false, set true;
create role backup_reader nologin bypassrls;
grant usage on schema public to api_writer, system_jobs;

create schema private;
revoke all on schema private from public;
grant usage on schema private to api_writer, system_jobs;

create table private.settings (key text primary key, value text not null);
revoke all on private.settings from public, anon, authenticated, api_writer;

create table public.spike_notes (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null,
  amount numeric(12, 2) not null
);
alter table public.spike_notes enable row level security;
revoke all on public.spike_notes from anon, authenticated;
grant select, insert on public.spike_notes to api_writer;
create policy "writer_reads" on public.spike_notes for select to api_writer using (owner_id = (select auth.uid()));
create policy "writer_inserts_own" on public.spike_notes for insert to api_writer with check (owner_id = (select auth.uid()));

create table public.outbox (
  id bigint generated always as identity primary key,
  event text not null,
  payload jsonb not null,
  attempts int not null default 0,
  sent_at timestamptz,
  last_request_id bigint,
  dispatch_nonce text,
  created_at timestamptz not null default now()
);
alter table public.outbox enable row level security;
revoke all on public.outbox from anon, authenticated;
grant insert on public.outbox to api_writer;
create policy "writer_inserts_outbox" on public.outbox for insert to api_writer with check (true);
grant select, update on public.outbox to system_jobs;
create policy "jobs_manage_outbox" on public.outbox for all to system_jobs using (true) with check (true);

create function private.dispatch_outbox(outbox_id bigint)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  nonce text := encode(extensions.gen_random_bytes(32), 'hex');
  url text := (select s.value from private.settings s where s.key = 'outbox_dispatch_url');
  request_id bigint;
begin
  update public.outbox set dispatch_nonce = nonce where id = outbox_id;
  select net.http_post(url := url, body := jsonb_build_object('outbox_id', outbox_id, 'nonce', nonce),
    headers := jsonb_build_object('Content-Type', 'application/json')) into request_id;
  update public.outbox set attempts = attempts + 1, last_request_id = request_id where id = outbox_id;
  return request_id;
end;
$$;
revoke execute on function private.dispatch_outbox from public, anon, authenticated, api_writer;

create function private.outbox_after_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$ begin perform private.dispatch_outbox(new.id); return null; end; $$;
revoke execute on function private.outbox_after_insert from public, anon, authenticated, api_writer;
create trigger outbox_dispatch after insert on public.outbox for each row execute function private.outbox_after_insert();

create function private.outbox_sweep()
returns int language plpgsql security definer set search_path = ''
as $$
declare pending record; total int := 0;
begin
  for pending in select id from public.outbox
    where sent_at is null and attempts < 10
      and created_at < now() - make_interval(mins => least(power(2, attempts)::int, 60))
  loop perform private.dispatch_outbox(pending.id); total := total + 1; end loop;
  return total;
end;
$$;
revoke execute on function private.outbox_sweep from public, anon, authenticated, api_writer;
grant execute on function private.outbox_sweep to system_jobs;
select cron.schedule('outbox-sweep', '*/5 * * * *', $$ begin; set local role system_jobs; select private.outbox_sweep(); commit; $$);
