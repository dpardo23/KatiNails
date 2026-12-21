-- Permisos por defecto y roles propios.
-- La API es la única puerta de escritura: anon y authenticated nunca escriben en public.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- 1. Lo que ya existe en public
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

-- 2. Lo que creen las próximas migraciones
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;
-- PUBLIC recibe EXECUTE de forma global: revocarlo con "in schema" no tiene efecto.
alter default privileges for role postgres revoke execute on functions from public;
-- Las extensiones no cambian: sus funciones son de supabase_admin, no de postgres.

-- 3. Funciones y tablas internas: fuera de la API de datos
create schema private;
revoke all on schema private from public;

-- 4. Rol con el que escribe la API, dentro de cada transacción
create role api_writer nologin inherit nobypassrls;
-- Obligatorio: sin esto, auth.uid() falla por falta de permiso en el esquema auth.
grant authenticated to api_writer;
grant usage on schema public, private to api_writer;

-- 5. Rol con el que se conecta la API: solo puede tomar api_writer.
-- Su contraseña se fija fuera de las migraciones.
create role api_login login noinherit nobypassrls;
grant api_writer to api_login with inherit false, set true;

-- 6. Envío del outbox. Su cola la lee cualquier rol con conexión: nada secreto pasa por ella.
create extension if not exists pg_net with schema extensions;
