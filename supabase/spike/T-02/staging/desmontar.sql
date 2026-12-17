-- Borra todo lo que cargó montar.sql. Staging vuelve a como estaba (las extensiones pg_net y pg_cron quedan).
select cron.unschedule('outbox-sweep') where exists (select 1 from cron.job where jobname = 'outbox-sweep');
drop table if exists public.outbox cascade;
drop table if exists public.spike_notes cascade;
drop schema if exists private cascade;
delete from auth.users where email like '%@spike.example.test';
revoke all on schema public from api_writer, system_jobs;
revoke system_jobs from postgres;
drop role if exists api_login;
drop role if exists api_writer;
drop role if exists system_jobs;
drop role if exists backup_reader;

-- Antes de la prueba staging no tenía estas extensiones.
drop extension if exists pg_cron;
drop extension if exists pg_net;
