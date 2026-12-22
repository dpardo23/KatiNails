-- Cuentas: rol, perfil, contacto, aceptaciones de documentos y consentimientos.
-- Cada persona lee solo lo suyo. Escribe solo api_writer, y solo a nombre de la persona de los claims.
-- La migración corre en una sola transacción y todos sus índices son de tablas nuevas.
-- squawk-ignore-file prefer-robust-stmts, require-concurrent-index-creation

set lock_timeout = '5s';
set statement_timeout = '60s';

-- 1. Rol: uno por cuenta
create table public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('client', 'employee', 'admin', 'backup'))
);

-- 2. Perfil. Una cuenta sin activar todavía no tiene usuaria.
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete restrict,
  status text not null check (status in ('active', 'pending_activation')),
  first_names text not null
    check (btrim(first_names) <> '' and char_length(first_names) <= 50),
  -- Un apellido vacío se guarda como null, nunca como ''.
  paternal_last_name text
    check (btrim(paternal_last_name) <> '' and char_length(paternal_last_name) <= 50),
  maternal_last_name text
    check (btrim(maternal_last_name) <> '' and char_length(maternal_last_name) <= 50),
  locale text not null check (locale in ('es', 'en', 'pt')),
  created_at timestamptz not null default now(),
  constraint profiles_user_unless_pending
    check (user_id is not null or status = 'pending_activation'),
  constraint profiles_one_last_name
    check (num_nonnulls(paternal_last_name, maternal_last_name) >= 1)
);

-- 3. Contacto: el dato más sensible del perfil, en su propia tabla
create table public.profile_contacts (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  -- Forma E.164 general; la regla de cada país vive en el dominio.
  phone text not null check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  -- La mantienen los triggers de abajo: el celular del personal no cuenta como repetido.
  is_client_phone boolean not null default true,
  email text check (email = lower(email) and char_length(email) <= 254),
  -- Forma que se compara para buscar duplicados.
  email_normalized text unique
    check (email_normalized = lower(email_normalized) and char_length(email_normalized) <= 254),
  email_verified_at timestamptz,
  created_at timestamptz not null default now(),
  constraint profile_contacts_email_pair
    check ((email is null) = (email_normalized is null)),
  constraint profile_contacts_verified_email
    check (email_verified_at is null or email is not null)
);

create unique index profile_contacts_client_phone_key
  on public.profile_contacts (phone) where is_client_phone;

-- Una cuenta sin rol todavía (sin activar) cuenta como clienta.
create function private.set_is_client_phone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.is_client_phone := not exists (
    select from public.profiles p
    join public.user_roles r on r.user_id = p.user_id
    where p.id = new.profile_id and r.role <> 'client'
  );
  return new;
end;
$$;

create trigger profile_contacts_set_is_client_phone
  before insert or update on public.profile_contacts
  for each row execute function private.set_is_client_phone();

-- Si cambia el rol, o el perfil recibe su usuaria, se vuelve a calcular con el trigger de arriba.
create function private.refresh_is_client_phone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profile_contacts c
  set is_client_phone = default
  from public.profiles p
  where p.id = c.profile_id and p.user_id in (old.user_id, new.user_id);
  return null;
end;
$$;

create trigger user_roles_refresh_is_client_phone
  after insert or update or delete on public.user_roles
  for each row execute function private.refresh_is_client_phone();

create trigger profiles_refresh_is_client_phone
  after update of user_id on public.profiles
  for each row execute function private.refresh_is_client_phone();

-- 4. Aceptación de los documentos legales: prueba legal, inmutable
create table public.legal_acceptances (
  id bigint generated always as identity primary key,
  -- Sin llave foránea: la prueba sobrevive a la cuenta, y su id ya no lleva a ningún dato personal.
  -- Una cuenta completa no se borra sin querer: lo impiden sus filas de profiles y consents.
  user_id uuid not null,
  document text not null check (document in ('terms', 'privacy')),
  version text not null check (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  locale text not null check (locale in ('es', 'en', 'pt')),
  device jsonb not null check (jsonb_typeof(device) = 'object'),
  age_declaration text not null check (age_declaration in ('adult', 'minor_14_18')),
  accepted_at timestamptz not null default now(),
  unique (user_id, document, version)
);

create function private.reject_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is immutable: % rejected', tg_table_name, tg_op
    using errcode = 'insufficient_privilege';
end;
$$;

-- Por sentencia: rechaza también TRUNCATE y los cambios que no tocan ninguna fila.
create trigger legal_acceptances_immutable
  before update or delete or truncate on public.legal_acceptances
  for each statement execute function private.reject_change();
-- "always": tampoco se salta con session_replication_role = replica.
alter table public.legal_acceptances enable always trigger legal_acceptances_immutable;

-- 5. Consentimientos: cada cambio es una fila nueva; vale la última de cada tipo
create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete restrict,
  type text not null check (type in ('photos', 'promotions', 'health')),
  granted boolean not null,
  created_at timestamptz not null default now()
);

create index consents_user_id_type_created_at_idx
  on public.consents (user_id, type, created_at desc);

create trigger consents_never_edited
  before update on public.consents
  for each statement execute function private.reject_change();
alter table public.consents enable always trigger consents_never_edited;

-- 6. Permisos. service_role salta RLS: tampoco entra a estas tablas.
revoke all on public.user_roles, public.profiles, public.profile_contacts,
  public.legal_acceptances, public.consents from service_role;
revoke all on sequence public.legal_acceptances_id_seq, public.consents_id_seq from service_role;

-- api_writer hereda esta lectura de authenticated.
grant select on public.user_roles, public.profiles, public.profile_contacts,
  public.legal_acceptances, public.consents to authenticated;

-- Por columna: las fechas, la verificación del correo y is_client_phone las pone solo la base.
grant insert (user_id, role) on public.user_roles to api_writer;
grant insert (id, user_id, status, first_names, paternal_last_name, maternal_last_name, locale)
  on public.profiles to api_writer;
grant insert (profile_id, phone, email, email_normalized) on public.profile_contacts to api_writer;
grant insert (user_id, document, version, locale, device, age_declaration)
  on public.legal_acceptances to api_writer;
grant insert (user_id, type, granted) on public.consents to api_writer;

-- 7. RLS
alter table public.user_roles enable row level security;
alter table public.profiles enable row level security;
alter table public.profile_contacts enable row level security;
alter table public.legal_acceptances enable row level security;
alter table public.consents enable row level security;

create policy "own_role_read" on public.user_roles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own_client_role_insert" on public.user_roles
  for insert to api_writer
  with check (user_id = (select auth.uid()) and role = 'client');

create policy "own_profile_read" on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own_profile_insert" on public.profiles
  for insert to api_writer with check (user_id = (select auth.uid()));

create policy "own_contact_read" on public.profile_contacts
  for select to authenticated
  using (profile_id in (select p.id from public.profiles p where p.user_id = (select auth.uid())));
create policy "own_contact_insert" on public.profile_contacts
  for insert to api_writer
  with check (
    profile_id in (select p.id from public.profiles p where p.user_id = (select auth.uid()))
  );

create policy "own_acceptances_read" on public.legal_acceptances
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own_acceptances_insert" on public.legal_acceptances
  for insert to api_writer with check (user_id = (select auth.uid()));

create policy "own_consents_read" on public.consents
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own_consents_insert" on public.consents
  for insert to api_writer with check (user_id = (select auth.uid()));

-- El personal necesita el segundo factor para leer o escribir cualquiera de estas tablas.
create policy "staff_requires_aal2" on public.user_roles
  as restrictive to authenticated, api_writer
  using (((select auth.jwt()) ->> 'user_role') = 'client' or ((select auth.jwt()) ->> 'aal') = 'aal2');
create policy "staff_requires_aal2" on public.profiles
  as restrictive to authenticated, api_writer
  using (((select auth.jwt()) ->> 'user_role') = 'client' or ((select auth.jwt()) ->> 'aal') = 'aal2');
create policy "staff_requires_aal2" on public.profile_contacts
  as restrictive to authenticated, api_writer
  using (((select auth.jwt()) ->> 'user_role') = 'client' or ((select auth.jwt()) ->> 'aal') = 'aal2');
create policy "staff_requires_aal2" on public.legal_acceptances
  as restrictive to authenticated, api_writer
  using (((select auth.jwt()) ->> 'user_role') = 'client' or ((select auth.jwt()) ->> 'aal') = 'aal2');
create policy "staff_requires_aal2" on public.consents
  as restrictive to authenticated, api_writer
  using (((select auth.jwt()) ->> 'user_role') = 'client' or ((select auth.jwt()) ->> 'aal') = 'aal2');

-- 8. Duplicados del registro: solo dos booleanos, sin datos de la otra cuenta
create function private.registration_conflicts(email_normalized text, phone text)
returns table (email_taken boolean, phone_taken boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (select from public.profile_contacts c
      where c.email_normalized = registration_conflicts.email_normalized),
    exists (select from public.profile_contacts c
      where c.phone = registration_conflicts.phone and c.is_client_phone);
$$;
grant execute on function private.registration_conflicts(text, text) to api_writer;

-- 9. Alta a medias: la API creó la usuaria y murió antes de guardar su perfil, o Auth la creó y
-- respondió con error. Sin esto, ese correo quedaría tomado para siempre. La API guarda en
-- app_metadata la marca de su llave de idempotencia: con la misma marca, la usuaria es propia y se
-- sigue con ella. De otra marca y con menos de 5 minutos, esa alta puede seguir viva: no se da su id.
-- Nunca devuelve una cuenta con perfil ni una unida a Google.
create function private.find_orphan_registration(email text, idempotency_mark text)
returns table (id uuid, state text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    case when s.state = 'in_progress' then null else u.id end,
    s.state
  from auth.users u
  cross join lateral (
    select case
      when u.raw_app_meta_data ->> 'idempotency_mark' = find_orphan_registration.idempotency_mark
        then 'own'
      -- Un registro en curso nunca dura tanto.
      when u.created_at >= now() - interval '5 minutes' then 'in_progress'
      else 'abandoned'
    end as state
  ) s
  where u.email = find_orphan_registration.email
    and not u.is_sso_user
    and u.raw_app_meta_data ->> 'origin' = 'api'
    and not exists (select from public.profiles p where p.user_id = u.id)
    and not exists (
      select from auth.identities i where i.user_id = u.id and i.provider <> 'email');
$$;
grant execute on function private.find_orphan_registration(text, text) to api_writer;

-- 10. Alta de usuarias en Auth: solo por la API o con Google.
-- app_metadata solo lo escribe el servidor; lo que manda el teléfono va en user_metadata.
create function private.before_user_created(event jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  provider text := event #>> '{user,app_metadata,provider}';
  origin text := event #>> '{user,app_metadata,origin}';
begin
  -- Nunca el evento completo: lleva el correo.
  raise log 'before_user_created: provider=%, origin=%', provider, origin;
  if origin = 'api' or provider = 'google' then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'Registro solo por la API')
  );
end;
$$;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.before_user_created(jsonb) to supabase_auth_admin;
