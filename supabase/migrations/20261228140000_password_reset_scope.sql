-- Alcance de recuperar la contraseña: cuentas activas, y cada tipo de código con su forma de uso.
-- El código de verificación se usa con sesión; el de recuperar la contraseña, sin ella.
-- La migración corre en una sola transacción.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- 1. Cuenta de un correo: solo las activas. Lo demás no cambia.
create or replace function private.find_password_reset_account(email text)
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
    and p.status = 'active'
    and r.role in ('client', 'employee', 'admin');
$$;

-- 2. Con sesión, solo el código de verificación propio
alter policy "own_codes_read" on private.email_codes
  using (kind = 'email_verification' and user_id = (select auth.uid()));
alter policy "own_codes_insert" on private.email_codes
  with check (kind = 'email_verification' and user_id = (select auth.uid()));
alter policy "own_codes_update" on private.email_codes
  using (kind = 'email_verification' and user_id = (select auth.uid()))
  with check (kind = 'email_verification' and user_id = (select auth.uid()));

-- 3. Los intentos de un correo sin cuenta se usan solo sin sesión
alter policy "api_all" on private.password_reset_decoys
  using ((select auth.uid()) is null)
  with check ((select auth.uid()) is null);
