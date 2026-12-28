-- Fallos seguidos al iniciar sesión, por correo y por IP.
-- La migración corre en una sola transacción y su índice es de una tabla nueva.
-- squawk-ignore-file prefer-robust-stmts, require-concurrent-index-creation

set lock_timeout = '5s';
set statement_timeout = '60s';

-- Sin usuaria: la API no sabe si la cuenta existe. La espera se calcula en el dominio.
create table private.sign_in_failures (
  -- Huella de 64 caracteres hexadecimales: nunca una IP ni un correo en claro.
  bucket text primary key check (bucket ~ '^[0-9a-f]{64}$'),
  -- squawk-ignore prefer-bigint-over-int
  failures integer not null check (failures >= 1),
  last_failed_at timestamptz not null
);

-- Para borrar lo viejo de cualquier huella.
create index sign_in_failures_last_failed_at_idx on private.sign_in_failures (last_failed_at);

alter table private.sign_in_failures enable row level security;
grant select, insert, update, delete on private.sign_in_failures to api_writer;
create policy "api_all" on private.sign_in_failures
  for all to api_writer using (true) with check (true);
