-- Recuperar la contraseña: su tipo de código, su evento en el outbox y la búsqueda de la cuenta.
-- Los comandos son públicos: api_writer corre sin claims, porque el correo puede ser también del personal.
-- La migración corre en una sola transacción, su índice es de una tabla nueva y email_codes tiene
-- una fila por persona: comprobarla al cambiar la restricción es inmediato. La nueva admite todo lo
-- que admitía la anterior.
-- squawk-ignore-file prefer-robust-stmts, require-concurrent-index-creation, constraint-missing-not-valid, ban-drop-constraint

set lock_timeout = '5s';
set statement_timeout = '60s';

-- 1. Códigos: un tipo nuevo. Sin sesión, la API solo ve y cambia los de ese tipo.
alter table private.email_codes
  drop constraint email_codes_kind_check,
  add constraint email_codes_kind_check check (kind in ('email_verification', 'password_reset'));

create policy "password_reset_read" on private.email_codes
  for select to api_writer
  using (kind = 'password_reset' and (select auth.uid()) is null);
create policy "password_reset_insert" on private.email_codes
  for insert to api_writer
  with check (kind = 'password_reset' and (select auth.uid()) is null);
create policy "password_reset_update" on private.email_codes
  for update to api_writer
  using (kind = 'password_reset' and (select auth.uid()) is null)
  with check (kind = 'password_reset' and (select auth.uid()) is null);

-- 2. Outbox: sin sesión se deja un solo evento. La condición de lectura no cambia.
alter policy "staff_requires_aal2" on public.outbox
  with check (
    ((select auth.jwt()) ->> 'user_role') = 'client'
    or ((select auth.jwt()) ->> 'aal') = 'aal2'
    or ((select auth.uid()) is null and event = 'password_reset_requested')
  );

-- 3. Cuenta de un correo, el mismo con el que se inicia sesión. Vale para clientas y personal,
-- con contraseña o solo con Google. El rol técnico "backup" no es de una persona.
create function private.find_password_reset_account(email text)
returns table (
  id uuid, role text, locale text, first_names text, last_names text, phone text
)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, r.role, p.locale, p.first_names, p.last_names, c.phone
  from auth.users u
  join public.profiles p on p.user_id = u.id
  join public.user_roles r on r.user_id = u.id
  left join public.profile_contacts c on c.profile_id = p.id
  where u.email = find_password_reset_account.email
    and not u.is_sso_user
    and r.role in ('client', 'employee', 'admin');
$$;
grant execute on function private.find_password_reset_account(text) to api_writer;

-- 4. Intentos de un correo sin cuenta: la respuesta es la misma exista o no.
create table private.password_reset_decoys (
  -- Huella de 64 caracteres hexadecimales: nunca un correo en claro.
  bucket text primary key check (bucket ~ '^[0-9a-f]{64}$'),
  -- squawk-ignore prefer-bigint-over-int
  attempts integer not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes'
);

-- Para borrar lo vencido de cualquier huella.
create index password_reset_decoys_expires_at_idx on private.password_reset_decoys (expires_at);

alter table private.password_reset_decoys enable row level security;
grant select, insert, update, delete on private.password_reset_decoys to api_writer;
create policy "api_all" on private.password_reset_decoys
  for all to api_writer using (true) with check (true);
