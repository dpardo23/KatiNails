-- Códigos por correo y envío del outbox: trigger al insertar, barrido cada 5 minutos y su rol.
-- La migración corre en una sola transacción y el outbox todavía tiene pocas filas.
-- squawk-ignore-file prefer-robust-stmts, require-concurrent-index-creation, require-concurrent-index-deletion
-- cspell:ignore HMAC

set lock_timeout = '5s';
set statement_timeout = '60s';

-- 1. Códigos por correo: uno vigente por persona y tipo. Un código nuevo reemplaza la fila.
create table private.email_codes (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('email_verification')),
  -- Cambia con cada código y entra en su huella: lo pone la API.
  id uuid not null,
  -- HMAC-SHA-256 con una llave que la base no tiene. Nunca el código.
  code_hash bytea not null check (octet_length(code_hash) = 32),
  -- squawk-ignore prefer-bigint-over-int
  attempts integer not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  primary key (user_id, kind)
);

alter table private.email_codes enable row level security;
grant select, insert (user_id, kind, id, code_hash),
  update (id, code_hash, attempts, created_at, expires_at)
  on private.email_codes to api_writer;

create policy "own_codes_read" on private.email_codes
  for select to api_writer using (user_id = (select auth.uid()));
create policy "own_codes_insert" on private.email_codes
  for insert to api_writer with check (user_id = (select auth.uid()));
create policy "own_codes_update" on private.email_codes
  for update to api_writer
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 2. La API marca el correo verificado, solo en el contacto propio. También le permite bloquear la fila.
grant update (email_verified_at) on public.profile_contacts to api_writer;
create policy "own_contact_update" on public.profile_contacts
  for update to api_writer
  using (profile_id in (select p.id from public.profiles p where p.user_id = (select auth.uid())))
  with check (
    profile_id in (select p.id from public.profiles p where p.user_id = (select auth.uid()))
  );

-- 3. Un evento también se cierra sin enviar: se guarda el motivo, como un código estable
alter table public.outbox
  add column discard_reason text check (discard_reason ~ '^[a-z][a-z0-9_]*$');
drop index public.outbox_pending_idx;
create index outbox_pending_idx on public.outbox (created_at)
  where sent_at is null and discard_reason is null;

-- 4. Dirección de outbox-dispatch: una sola fila, distinta en cada entorno. No es secreta.
create table private.outbox_settings (
  id boolean primary key default true check (id),
  -- Una dirección mal escrita se rechaza aquí, no al registrar una cuenta.
  dispatch_url text not null check (dispatch_url ~ '^https?://[^[:space:]]+$')
);
alter table private.outbox_settings enable row level security;

-- 5. Envío. La cola de pg_net la lee cualquier rol con conexión: solo van el id y el valor de un uso.
-- Sin dirección no hay pedido, y devuelve null.
create function private.request_dispatch(outbox_id bigint, dispatch_nonce bytea)
returns bigint
language sql
set search_path = ''
as $$
  select net.http_post(url := s.dispatch_url, body := jsonb_build_object(
    'outbox_id', request_dispatch.outbox_id,
    'dispatch_nonce', encode(request_dispatch.dispatch_nonce, 'hex')))
  from private.outbox_settings s;
$$;

create function private.dispatch_new_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.request_dispatch(new.id, new.dispatch_nonce) is not null then
    new.attempts := 1;
    new.last_attempt_at := now();
  end if;
  return new;
end;
$$;

create trigger outbox_dispatch_new_event
  before insert on public.outbox
  for each row execute function private.dispatch_new_event();

-- 6. Barrido: reintenta los pendientes a los 5, 10, 20… minutos del último intento, hasta 10 intentos.
-- Devuelve cuántos pidió enviar. Sin dirección no toma ninguno, así no gasta intentos.
create function private.sweep_outbox()
returns bigint
language sql
security definer
set search_path = ''
as $$
  with due as (
    select o.id
    from public.outbox o
    cross join private.outbox_settings
    where o.sent_at is null and o.discard_reason is null and o.attempts < 10
      and coalesce(o.last_attempt_at, o.created_at)
        <= now() - interval '5 minutes' * 2 ^ greatest(o.attempts - 1, 0)
    order by o.created_at
    limit 50
    for update of o skip locked
  ), claimed as (
    update public.outbox o
    set dispatch_nonce = extensions.gen_random_bytes(32),
      attempts = o.attempts + 1,
      last_attempt_at = now()
    from due
    where o.id = due.id
    returning o.id, o.dispatch_nonce
  )
  select count(private.request_dispatch(c.id, c.dispatch_nonce)) from claimed c;
$$;
grant usage on schema private to system_jobs;
grant execute on function private.sweep_outbox() to system_jobs;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('sweep_outbox', '*/5 * * * *',
  'set local role system_jobs; select private.sweep_outbox()');

-- 7. Rol con el que se conecta outbox-dispatch: solo lee y cierra eventos.
-- Su contraseña se fija fuera de las migraciones.
create role outbox_dispatcher login noinherit nobypassrls;
grant usage on schema public to outbox_dispatcher;
grant select, update (payload, sent_at, discard_reason, dispatch_nonce)
  on public.outbox to outbox_dispatcher;
create policy "dispatcher_read" on public.outbox
  for select to outbox_dispatcher using (true);
create policy "dispatcher_update" on public.outbox
  for update to outbox_dispatcher using (true) with check (true);
