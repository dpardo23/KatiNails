-- Spike T-08 (no se fusiona): hook "before user created".
-- Deja crear la usuaria solo si viene de la API (app_metadata.origin = 'api', que solo pone la llave
-- secreta) o de Google. Un registro directo con la llave publicable se rechaza.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;

create or replace function private.spike_before_user_created(event jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  app_meta jsonb := coalesce(event -> 'user' -> 'app_metadata', '{}'::jsonb);
begin
  -- Rastro para la prueba: qué ve el hook en cada camino.
  raise log 'spike_before_user_created: %', event::text;
  if app_meta ->> 'origin' = 'api' or app_meta ->> 'provider' = 'google' then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'Registro solo por la API')
  );
end;
$$;

revoke execute on function private.spike_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function private.spike_before_user_created(jsonb) to supabase_auth_admin;
