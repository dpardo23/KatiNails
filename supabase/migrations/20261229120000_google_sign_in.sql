-- Continuar con Google: la base vincula la cuenta de Google antes de que Auth abra la sesión.
-- Con la identidad ya guardada, Auth entra por el id de Google y no compara correos.
-- La migración corre en una sola transacción.
-- cspell:ignore reauthentication
-- squawk-ignore-file prefer-robust-stmts

set lock_timeout = '5s';
set statement_timeout = '60s';

-- 1. Cuenta de un token de Google ya verificado por la API. Sin filas: no hay ninguna cuenta.
--   linked:  la cuenta queda como estaba, con Google vinculado.
--   claimed: su correo no estaba verificado; quien entra con Google empieza con accesos nuevos.
--   blocked: no se vincula y no cambia nada.
create function private.link_google_account(
  google_sub text, google_email text, email_normalized text
)
returns table (id uuid, email text, state text, has_profile boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_id uuid;
  is_linked boolean;
  needs_claim boolean;
  account record;
begin
  perform pg_advisory_xact_lock(
    hashtextextended('google_link:' || link_google_account.email_normalized, 0));

  -- Primero por el id de Google, después por el correo del perfil y al final por el de Auth.
  select i.user_id into account_id from auth.identities i
  where i.provider = 'google' and i.provider_id = google_sub;
  is_linked := found;
  if not is_linked then
    select p.user_id into account_id
    from public.profile_contacts c join public.profiles p on p.id = c.profile_id
    where c.email_normalized = link_google_account.email_normalized;
    -- Un perfil sin activar todavía no tiene usuaria.
    if found and account_id is null then
      return query select null::uuid, null::text, 'blocked', true;
      return;
    end if;
  end if;
  if account_id is null then
    select u.id into account_id from auth.users u
    where u.email = lower(google_email) and not u.is_sso_user;
  end if;
  if account_id is null then
    -- Auth también compara el correo guardado en cada identidad, que puede no ser el de su cuenta.
    if exists (select from auth.identities i where i.email = lower(google_email)) then
      return query select null::uuid, null::text, 'blocked', false;
    end if;
    return;
  end if;

  -- Se lee después de bloquear: así se ve lo último que se guardó.
  perform from auth.users u where u.id = account_id for update;
  perform from public.profile_contacts c join public.profiles p on p.id = c.profile_id
  where p.user_id = account_id for update of c;
  select u.email::text as auth_email, u.is_sso_user, u.banned_until, u.deleted_at,
    -- Para Auth, '' tampoco es una contraseña.
    coalesce(u.encrypted_password, '') <> '' as has_password,
    r.role, p.id as profile_id, p.status, c.email as contact_email,
    c.email_normalized as contact_normalized, c.email_verified_at
  into strict account
  from auth.users u
  left join public.user_roles r on r.user_id = u.id
  left join public.profiles p on p.user_id = u.id
  left join public.profile_contacts c on c.profile_id = p.id
  where u.id = account_id;

  id := account_id;
  email := coalesce(account.contact_email, account.auth_email);
  has_profile := account.profile_id is not null;
  needs_claim := case when has_profile
    then account.email_verified_at is null else account.has_password end;

  if account.is_sso_user
    or account.deleted_at is not null
    or account.banned_until > now()
    or (account.role is distinct from 'client' and (has_profile or account.role is not null))
    or (has_profile and account.status <> 'active')
    or (has_profile and (needs_claim or not is_linked)
      and account.contact_normalized is distinct from link_google_account.email_normalized)
    -- El correo con el que se entra tiene que ser el mismo que se da por verificado.
    or (needs_claim
      and account.auth_email is distinct from coalesce(account.contact_email, lower(google_email)))
  then
    state := 'blocked';
    return next;
    return;
  end if;

  if needs_claim then
    -- Sin contraseña es null. Los textos van en '': Auth no sabe leer null en ellos.
    update auth.users u set
      encrypted_password = null,
      confirmation_token = '', confirmation_sent_at = null,
      recovery_token = '', recovery_sent_at = null,
      email_change = '', email_change_token_new = '', email_change_token_current = '',
      email_change_confirm_status = 0, email_change_sent_at = null,
      phone_change = '', phone_change_token = '', phone_change_sent_at = null,
      reauthentication_token = '', reauthentication_sent_at = null,
      updated_at = now()
    where u.id = account_id;
    -- Los refresh tokens se borran con su sesión.
    delete from auth.sessions s where s.user_id = account_id;
    delete from auth.mfa_factors f where f.user_id = account_id;
    delete from auth.one_time_tokens t where t.user_id = account_id;
    delete from auth.identities i where i.user_id = account_id and i.provider = 'email';
    update public.profile_contacts c set email_verified_at = now()
    where c.profile_id = account.profile_id;
  end if;

  if not is_linked then
    -- Lo mínimo: Auth completa los datos al entrar.
    insert into auth.identities (
      provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
    ) values (
      google_sub, account_id,
      jsonb_build_object('sub', google_sub, 'email', lower(google_email), 'email_verified', true),
      'google', now(), now(), now()
    );
  end if;
  if account.role is null then
    insert into public.user_roles (user_id, role) values (account_id, 'client');
  end if;

  state := case when needs_claim then 'claimed' else 'linked' end;
  return next;
end;
$$;
grant execute on function private.link_google_account(text, text, text) to api_writer;

-- 2. Cierra las sesiones de la persona de los claims. Sin claims no borra nada.
create function private.close_own_sessions()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.sessions s where s.user_id = (select auth.uid());
$$;
grant execute on function private.close_own_sessions() to api_writer;

-- 3. Una cuenta que nace con Google es de clienta. Va en la misma transacción que el alta: el primer
-- token ya lleva el rol, y si no se puede guardar, no queda ninguna usuaria.
create function private.set_google_client_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_roles (user_id, role) values (new.id, 'client');
  return null;
end;
$$;

create trigger users_set_google_client_role
  after insert on auth.users
  for each row when (new.raw_app_meta_data ->> 'provider' = 'google')
  execute function private.set_google_client_role();
