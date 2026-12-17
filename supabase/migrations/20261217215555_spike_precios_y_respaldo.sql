-- Spike T-06 (pruebas 38 y 39): precios públicos por vistas y rol que solo registra el respaldo.
-- Tablas mínimas: los nombres y columnas definitivos van en el catálogo real.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Catálogo. Cada tabla tiene columnas internas que el sitio no muestra (cost, internal_notes).
create table public.services (
  id bigint generated always as identity primary key,
  name text not null,
  price numeric(12, 2) not null,
  cost numeric(12, 2) not null default 0,
  internal_notes text,
  active boolean not null default true
);
create table public.addons (
  id bigint generated always as identity primary key,
  name text not null,
  price numeric(12, 2) not null,
  cost numeric(12, 2) not null default 0,
  active boolean not null default true
);
create table public.membership_plans (
  id bigint generated always as identity primary key,
  name text not null,
  price numeric(12, 2) not null,
  sessions bigint not null,
  internal_notes text,
  active boolean not null default true
);
create table public.gift_packages (
  id bigint generated always as identity primary key,
  name text not null,
  price numeric(12, 2) not null,
  internal_notes text,
  active boolean not null default true
);
-- Una tabla con datos de clientas, para comprobar que anon no la lee.
create table public.client_profiles (
  id bigint generated always as identity primary key,
  full_name text not null,
  phone text not null
);

-- Supabase da todo a anon y authenticated en cada tabla nueva de public: se quita.
revoke all on public.services, public.addons, public.membership_plans, public.gift_packages, public.client_profiles
  from anon, authenticated;
alter table public.services enable row level security;
alter table public.addons enable row level security;
alter table public.membership_plans enable row level security;
alter table public.gift_packages enable row level security;
alter table public.client_profiles enable row level security;

-- anon: solo las columnas que el sitio muestra (más active, que la vista filtra) y solo filas activas.
grant select (id, name, price, active) on public.services to anon;
grant select (id, name, price, active) on public.addons to anon;
grant select (id, name, price, sessions, active) on public.membership_plans to anon;
grant select (id, name, price, active) on public.gift_packages to anon;
create policy "anon_reads_active" on public.services for select to anon using (active);
create policy "anon_reads_active" on public.addons for select to anon using (active);
create policy "anon_reads_active" on public.membership_plans for select to anon using (active);
create policy "anon_reads_active" on public.gift_packages for select to anon using (active);

-- Vistas del sitio: con los permisos y la RLS de quien consulta; montos como texto.
create view public.site_services with (security_invoker = true) as
  select id, name, price::text as price from public.services where active;
create view public.site_addons with (security_invoker = true) as
  select id, name, price::text as price from public.addons where active;
create view public.site_membership_plans with (security_invoker = true) as
  select id, name, price::text as price, sessions from public.membership_plans where active;
create view public.site_gift_packages with (security_invoker = true) as
  select id, name, price::text as price from public.gift_packages where active;
revoke all on public.site_services, public.site_addons, public.site_membership_plans, public.site_gift_packages
  from anon, authenticated;
grant select on public.site_services, public.site_addons, public.site_membership_plans, public.site_gift_packages
  to anon;

-- Registro del respaldo.
create table public.backup_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null,
  succeeded boolean not null,
  duration_seconds bigint not null check (duration_seconds >= 0),
  created_at timestamptz not null default now()
);
revoke all on public.backup_runs from anon, authenticated;
alter table public.backup_runs enable row level security;

-- Rol del workflow: entra, inserta y nada más. La contraseña se pone aparte, nunca en una migración.
create role backup_reporter login nobypassrls noinherit;
grant usage on schema public to backup_reporter;
grant insert (started_at, succeeded, duration_seconds) on public.backup_runs to backup_reporter;
create policy "reporter_inserts" on public.backup_runs for insert to backup_reporter with check (true);

commit;
