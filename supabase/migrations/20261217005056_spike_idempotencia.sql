-- Spike T-03, prueba 16: llaves de idempotencia de los comandos.
-- Fuera de los esquemas expuestos: solo la API (api_writer) la usa.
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
create index command_idempotency_created_at_idx on private.command_idempotency (created_at);
alter table private.command_idempotency enable row level security;

revoke all on private.command_idempotency from public, anon, authenticated;
grant select, insert, update on private.command_idempotency to api_writer;

create policy "writer_reads_own_keys" on private.command_idempotency for select to api_writer
  using (user_id = (select auth.uid()));
create policy "writer_inserts_own_keys" on private.command_idempotency for insert to api_writer
  with check (user_id = (select auth.uid()));
create policy "writer_updates_own_keys" on private.command_idempotency for update to api_writer
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
