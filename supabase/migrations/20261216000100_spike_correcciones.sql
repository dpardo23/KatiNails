-- Spike T-02: correcciones de los advisors de Supabase.
drop policy "staff_requires_aal2" on public.spike_notes;
create policy "staff_requires_aal2" on public.spike_notes as restrictive to authenticated, api_writer
  using (((select auth.jwt()) ->> 'user_role') = 'client' or ((select auth.jwt()) ->> 'aal') = 'aal2');

alter function public.spike_write(text) set search_path = '';
create or replace function public.spike_write(note text)
returns void
language sql
set search_path = ''
as $$ insert into public.spike_notes (body, amount) values (note, 0); $$;

drop extension pg_net cascade;
create extension pg_net with schema extensions;
revoke all on schema net from backup_reader, api_login, api_writer;
