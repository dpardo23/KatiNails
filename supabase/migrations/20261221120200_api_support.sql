-- Soporte de la API de comandos: outbox, auditoría, idempotencia y límite de uso.
-- La migración corre en una sola transacción y todos sus índices son de tablas nuevas.
-- squawk-ignore-file prefer-robust-stmts, require-concurrent-index-creation

set lock_timeout = '5s';
set statement_timeout = '60s';

-- 1. Outbox: el comando deja aquí sus avisos, en su misma transacción
create table public.outbox (
  id bigint generated always as identity primary key,
  event text not null check (event ~ '^[a-z][a-z0-9_]*$'),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  -- squawk-ignore prefer-bigint-over-int
  attempts integer not null default 0 check (attempts >= 0),
  created_at timestamptz not null default now(),
  last_attempt_at timestamptz,
  sent_at timestamptz,
  -- Valor de un solo uso que prueba que el pedido de envío es legítimo. Se borra al enviar.
  dispatch_nonce bytea default extensions.gen_random_bytes(32)
);

create index outbox_pending_idx on public.outbox (created_at) where sent_at is null;

alter table public.outbox enable row level security;
revoke all on public.outbox from service_role;
revoke all on sequence public.outbox_id_seq from service_role;
-- Solo insertar, y solo el evento: sin SELECT, un "returning" falla.
grant insert (event, payload) on public.outbox to api_writer;
create policy "api_insert" on public.outbox for insert to api_writer with check (true);

-- 2. Auditoría: se escribe solo con record_audit y nunca cambia
create table public.audit_log (
  id bigint generated always as identity primary key,
  -- Hora del hecho; con una acción hecha sin conexión, distinta de la de recepción.
  occurred_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  actor_type text not null check (actor_type in ('staff', 'client', 'system')),
  -- Sin llave foránea: el registro sobrevive a la cuenta.
  actor_id uuid,
  actor_role text,
  action text not null check (action ~ '^[a-z][a-z0-9_]*$'),
  entity_type text not null,
  entity_id text,
  device jsonb check (jsonb_typeof(device) = 'object'),
  flags text[] not null default '{}',
  details jsonb not null default '{}' check (jsonb_typeof(details) = 'object'),
  request_id text
);

create index audit_log_occurred_at_idx on public.audit_log (occurred_at desc);
create index audit_log_actor_id_occurred_at_idx on public.audit_log (actor_id, occurred_at);
create index audit_log_action_occurred_at_idx on public.audit_log (action, occurred_at);
create index audit_log_entity_type_entity_id_idx on public.audit_log (entity_type, entity_id);

alter table public.audit_log enable row level security;
revoke all on public.audit_log from service_role;
revoke all on sequence public.audit_log_id_seq from service_role;

create trigger audit_log_immutable
  before update or delete or truncate on public.audit_log
  for each statement execute function private.reject_change();
alter table public.audit_log enable always trigger audit_log_immutable;

-- La persona y su rol salen de los claims verificados, nunca de un argumento.
create function private.record_audit(
  action text,
  entity_type text,
  entity_id text,
  request_id text,
  device jsonb default null,
  details jsonb default '{}',
  flags text[] default '{}',
  occurred_at timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  actor_role text := (select auth.jwt()) ->> 'user_role';
  actor_type text;
begin
  actor_type := case
    when actor_id is null then 'system'
    when actor_role = 'client' then 'client'
    when actor_role in ('employee', 'admin') then 'staff'
  end;
  if actor_type is null then
    raise exception 'record_audit: unknown actor role' using errcode = 'insufficient_privilege';
  end if;

  insert into public.audit_log (
    occurred_at, actor_type, actor_id, actor_role, action, entity_type, entity_id, device, flags,
    details, request_id
  ) values (
    record_audit.occurred_at, actor_type, actor_id, actor_role, record_audit.action,
    record_audit.entity_type, record_audit.entity_id, record_audit.device, record_audit.flags,
    record_audit.details, record_audit.request_id
  );
end;
$$;
grant execute on function
  private.record_audit(text, text, text, text, jsonb, jsonb, text[], timestamptz) to api_writer;

-- 3. Idempotencia de los comandos. Sin usuaria en los comandos públicos, como el registro.
create table private.command_idempotency (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete cascade,
  command text not null,
  key uuid not null,
  request_hash text not null,
  status text not null default 'in_progress' check (status in ('in_progress', 'done', 'failed')),
  resource_id uuid,
  -- squawk-ignore prefer-bigint-over-int
  response_status integer check (response_status between 100 and 599),
  -- Llega cifrada desde la API: puede traer una sesión.
  response text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint command_idempotency_user_id_key_key unique nulls not distinct (user_id, key),
  constraint command_idempotency_done_has_status
    check (status <> 'done' or response_status is not null)
);

create index command_idempotency_created_at_idx on private.command_idempotency (created_at);

alter table private.command_idempotency enable row level security;
grant select, insert (user_id, command, key, request_hash, status),
  update (status, resource_id, response_status, response, updated_at)
  on private.command_idempotency to api_writer;

create policy "own_keys_read" on private.command_idempotency
  for select to api_writer using (user_id is not distinct from (select auth.uid()));
create policy "own_keys_insert" on private.command_idempotency
  for insert to api_writer with check (user_id is not distinct from (select auth.uid()));
create policy "own_keys_update" on private.command_idempotency
  for update to api_writer
  using (user_id is not distinct from (select auth.uid()))
  with check (user_id is not distinct from (select auth.uid()));

-- 4. Límite de uso con ventana deslizante. Nadie toca la tabla: solo la función.
create table private.rate_limit_hits (
  id bigint generated always as identity primary key,
  -- Huella de 64 caracteres hexadecimales: nunca una IP ni un correo en claro.
  bucket text not null check (bucket ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null
);

create index rate_limit_hits_bucket_created_at_idx
  on private.rate_limit_hits (bucket, created_at);
-- Para borrar lo viejo de cualquier bucket.
create index rate_limit_hits_created_at_idx on private.rate_limit_hits (created_at);

alter table private.rate_limit_hits enable row level security;

-- Devuelve 0 si pasa (y registra el intento) o los segundos que faltan. Un rechazo no se registra.
-- Cada bucket usa siempre la misma ventana, de 24 horas como máximo.
create function private.consume_rate_limit(bucket text, max_hits integer, window_seconds integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  window_length interval := make_interval(secs => window_seconds);
  checked_at timestamptz;
  hits integer;
  frees_at timestamptz;
begin
  if bucket is null or max_hits is null or window_seconds is null
    or max_hits < 1 or window_seconds < 1 or window_seconds > 86400 then
    raise exception 'consume_rate_limit: invalid arguments'
      using errcode = 'invalid_parameter_value';
  end if;

  -- Una llamada a la vez por bucket, hasta el final de la transacción.
  perform pg_advisory_xact_lock(hashtextextended('rate_limit:' || bucket, 0));
  -- Después del bloqueo: now() es la hora en que empezó la transacción.
  checked_at := clock_timestamp();

  -- Los dos borrados saltan las filas que otra llamada ya tomó: ninguna espera a otra por ellas.
  delete from private.rate_limit_hits where id = any (array(
    select h.id from private.rate_limit_hits h
    where h.bucket = consume_rate_limit.bucket and h.created_at <= checked_at - window_length
    for update skip locked));
  -- De a poco, lo que dejaron los buckets que nadie volvió a usar.
  delete from private.rate_limit_hits where id = any (array(
    select h.id from private.rate_limit_hits h
    where h.created_at <= checked_at - interval '24 hours'
    order by h.created_at limit 100
    for update skip locked));

  -- Un intento vencido puede seguir ahí si otra llamada lo está borrando: no cuenta.
  select count(*) into hits
  from private.rate_limit_hits h
  where h.bucket = consume_rate_limit.bucket and h.created_at > checked_at - window_length;

  if hits < max_hits then
    insert into private.rate_limit_hits (bucket, created_at)
    values (consume_rate_limit.bucket, checked_at);
    return 0;
  end if;

  -- El intento que, al vencer, deja un lugar libre.
  select h.created_at + window_length into frees_at
  from private.rate_limit_hits h
  where h.bucket = consume_rate_limit.bucket and h.created_at > checked_at - window_length
  order by h.created_at desc offset max_hits - 1 limit 1;

  return least(
    greatest(ceil(extract(epoch from frees_at - checked_at))::integer, 1), window_seconds
  );
end;
$$;
grant execute on function private.consume_rate_limit(text, integer, integer) to api_writer;
