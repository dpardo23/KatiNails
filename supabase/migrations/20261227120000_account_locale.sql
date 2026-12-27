-- Idioma de la cuenta: la API lo cambia, solo en el perfil propio.
-- La migración corre en una sola transacción.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- Por columna: nada más del perfil se puede cambiar.
grant update (locale) on public.profiles to api_writer;
create policy "own_profile_update" on public.profiles
  for update to api_writer
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
