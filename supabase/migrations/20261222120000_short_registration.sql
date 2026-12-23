-- Registro corto: un solo campo de apellidos y el celular se completa después.
-- Se aplica antes de que haya cuentas reales: la API anterior deja de registrar hasta desplegar la nueva.
-- cspell:ignore nullable
-- squawk-ignore-file prefer-robust-stmts, ban-drop-column, adding-not-nullable-field, ban-drop-not-null, ban-drop-function

set lock_timeout = '5s';
set statement_timeout = '60s';

-- 1. Apellidos: una columna en lugar de dos
alter table public.profiles
  add column last_names text
    check (btrim(last_names) <> '' and char_length(last_names) <= 80);

-- concat_ws salta el apellido que no hay. Dos de 50 podrían pasar de 80: se corta, no se rechaza.
update public.profiles
set last_names = btrim(left(concat_ws(' ', paternal_last_name, maternal_last_name), 80));

-- Al borrar las columnas se van también profiles_one_last_name y sus permisos.
alter table public.profiles
  alter column last_names set not null,
  drop column paternal_last_name,
  drop column maternal_last_name;

grant insert (last_names) on public.profiles to api_writer;

-- 2. Celular opcional. Dos cuentas sin celular no chocan: el índice único no compara nulos.
alter table public.profile_contacts alter column phone drop not null;

-- 3. El registro ya no recibe el celular: solo busca el correo
drop function private.registration_conflicts(text, text);

create function private.is_email_taken(email_normalized text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select from public.profile_contacts c
    where c.email_normalized = is_email_taken.email_normalized);
$$;
grant execute on function private.is_email_taken(text) to api_writer;
