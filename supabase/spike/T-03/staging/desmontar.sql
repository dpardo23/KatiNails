-- Borra lo que cargó montar.sql. Se puede correr más de una vez.
drop view if exists public.spike_notes_view;
drop table if exists public.spike_notes;
drop table if exists public.user_roles;
drop function if exists public.custom_access_token_hook(jsonb);
drop schema if exists private cascade;
delete from auth.users where email like 't03-%@example.com';
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'api_writer') then
    revoke all on schema public from api_writer;
    revoke authenticated from api_writer;
  end if;
end;
$$;
drop role if exists api_login;
drop role if exists api_writer;
