-- Primera vez con Google: una cuenta con el correo sin verificar empieza de cero (ADR-0081), y las
-- consultas que necesita el paso de primera vez.
-- La migración solo crea o reemplaza funciones, y corre en una sola transacción.
-- cspell:ignore pkey

set lock_timeout = '5s';
set statement_timeout = '60s';

-- `claim_pending` significa ahora: la persona todavía no terminó el paso de primera vez. Vale solo
-- mientras no tiene perfil.

-- 1. Cuenta de un token de Google ya verificado por la API. Sin filas: no hay ninguna cuenta.
--   linked:    la cuenta queda como estaba, con Google vinculado.
--   restarted: se borró la cuenta sin verificar. `id` es el anterior, solo para la auditoría.
--   claimed:   ya se reinició y falta el paso de primera vez. `id` es null si Auth aún no creó la nueva.
--   blocked:   no se vincula y no cambia nada.
--   in_progress: hay un registro en curso con ese correo; no cambia nada.
create or replace function private.link_google_account(
  google_sub text, google_email text, email_normalized text
)
returns table (id uuid, email text, state text, has_profile boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_id uuid;
  is_linked boolean;
  is_pending boolean;
  is_unproven boolean;
  account record;
begin
  perform pg_advisory_xact_lock(
    hashtextextended('google_link:' || link_google_account.email_normalized, 0));

  -- Primero por el id de Google, después por el correo del perfil y al final por el de Auth.
  select i.user_id into found_id from auth.identities i
  where i.provider = 'google' and i.provider_id = link_google_account.google_sub;
  is_linked := found;
  if not is_linked then
    select p.user_id into found_id
    from public.profile_contacts c join public.profiles p on p.id = c.profile_id
    where c.email_normalized = link_google_account.email_normalized;
    has_profile := found;
    if not has_profile then
      select u.id into found_id from auth.users u
      where u.email = lower(google_email) and not u.is_sso_user;
    end if;
  end if;

  -- Se lee después de bloquear: así se ve lo último que se guardó.
  perform from auth.users u where u.id = found_id for update;
  perform from public.profile_contacts c join public.profiles p on p.id = c.profile_id
  where p.user_id = found_id for update of c;
  -- El permiso anterior se anula siempre: solo lo vuelve a dar quien llega al final.
  update private.google_sign_ins g set authorized_at = '-infinity'
  where g.google_sub = link_google_account.google_sub
  returning g.claim_pending and (g.account_id is null or g.account_id = found_id) into is_pending;
  is_pending := coalesce(is_pending, false);

  if found_id is null then
    -- Un perfil sin activar todavía no tiene usuaria. Y Auth también compara el correo guardado en
    -- cada identidad, que puede no ser el de su cuenta.
    if has_profile
      or exists (select from auth.identities i where i.email = lower(google_email)) then
      return query select null::uuid, null::text, 'blocked', has_profile;
      return;
    end if;
    insert into private.google_sign_ins as g (google_sub, account_id, claim_pending, authorized_at)
    values (link_google_account.google_sub, null, is_pending, clock_timestamp())
    on conflict on constraint google_sign_ins_pkey do update set
      account_id = null, claim_pending = excluded.claim_pending,
      authorized_at = excluded.authorized_at;
    if is_pending then
      return query select null::uuid, lower(google_email), 'claimed', false;
    end if;
    return;
  end if;

  select u.email::text as auth_email, u.is_sso_user, u.banned_until, u.deleted_at,
    -- Para Auth, '' tampoco es una contraseña.
    coalesce(u.encrypted_password, '') <> '' as has_password,
    -- El mismo criterio de private.find_orphan_registration
    u.raw_app_meta_data ->> 'origin' = 'api'
      and u.created_at >= now() - interval '5 minutes'
      and p.id is null
      and not exists (
        select from auth.identities i where i.user_id = u.id and i.provider <> 'email')
      as is_registering,
    r.role, p.id as profile_id, p.status, c.email as contact_email,
    c.email_normalized as contact_normalized, c.email_verified_at
  into strict account
  from auth.users u
  left join public.user_roles r on r.user_id = u.id
  left join public.profiles p on p.user_id = u.id
  left join public.profile_contacts c on c.profile_id = p.id
  where u.id = found_id;

  id := found_id;
  email := coalesce(account.contact_email, account.auth_email);
  has_profile := account.profile_id is not null;
  is_unproven := case when has_profile
    then account.email_verified_at is null else not is_linked or account.has_password end;

  if account.is_sso_user
    or account.deleted_at is not null
    or account.banned_until > now()
    or (account.role is distinct from 'client' and (has_profile or account.role is not null))
    or (has_profile and account.status <> 'active')
    or (has_profile and (is_unproven or not is_linked)
      and account.contact_normalized is distinct from link_google_account.email_normalized)
    -- El correo con el que se entra tiene que ser el mismo que se da por verificado.
    or (is_unproven
      and account.auth_email is distinct from coalesce(account.contact_email, lower(google_email)))
  then
    state := 'blocked';
    return next;
    return;
  end if;
  if account.is_registering then
    return query select null::uuid, null::text, 'in_progress', false;
    return;
  end if;

  if is_unproven then
    -- Auth no crearía la cuenta nueva si otra usuaria ya tiene una identidad con ese correo.
    if exists (select from auth.identities i
      where i.email = lower(google_email) and i.user_id <> found_id) then
      state := 'blocked';
      return next;
      return;
    end if;
    -- Lo demás cae en cascada con la usuaria. Las aceptaciones y la auditoría quedan. Si otra tabla
    -- apunta a la cuenta, la base rechaza el borrado y no cambia nada.
    delete from public.consents c where c.user_id = found_id;
    delete from public.profiles p where p.user_id = found_id;
    delete from auth.flow_state f where f.user_id = found_id;
    delete from auth.users u where u.id = found_id;
    -- Va después: la cascada se lleva el permiso anterior de la cuenta.
    insert into private.google_sign_ins as g (google_sub, account_id, claim_pending, authorized_at)
    values (link_google_account.google_sub, null, true, clock_timestamp())
    on conflict on constraint google_sign_ins_pkey do update set
      account_id = null, claim_pending = true, authorized_at = excluded.authorized_at;
    return query select found_id, lower(google_email), 'restarted', false;
    return;
  end if;

  if not is_linked then
    -- Lo mínimo: Auth completa los datos al entrar.
    insert into auth.identities (
      provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
    ) values (
      link_google_account.google_sub, found_id,
      jsonb_build_object(
        'sub', link_google_account.google_sub, 'email', lower(google_email), 'email_verified', true),
      'google', now(), now(), now()
    );
  end if;
  if account.role is null then
    insert into public.user_roles (user_id, role) values (found_id, 'client');
  end if;
  is_pending := is_pending and not has_profile;
  insert into private.google_sign_ins as g (google_sub, account_id, claim_pending, authorized_at)
  values (link_google_account.google_sub, found_id, is_pending, clock_timestamp())
  on conflict on constraint google_sign_ins_pkey do update set
    account_id = excluded.account_id, claim_pending = excluded.claim_pending,
    authorized_at = excluded.authorized_at;

  state := case when is_pending then 'claimed' else 'linked' end;
  return next;
end;
$$;

-- 2. La API ya tiene la sesión: el permiso pasa a la cuenta que Auth acaba de crear, y así se borra
-- con ella. El aviso sigue pendiente hasta que haya perfil.
create or replace function private.finish_google_sign_in(google_sub text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.google_sign_ins g set account_id = i.user_id
  from auth.identities i
  where g.google_sub = finish_google_sign_in.google_sub
    and i.provider = 'google' and i.provider_id = g.google_sub;
  -- De a poco, los permisos viejos. Salta los que otra llamada ya tomó.
  delete from private.google_sign_ins where google_sign_ins.google_sub = any (array(
    select g.google_sub from private.google_sign_ins g
    where not g.claim_pending and g.authorized_at < now() - interval '1 hour'
    order by g.authorized_at limit 100
    for update skip locked));
$$;

-- 3. Correo de la persona de la sesión, si su cuenta existe y es el de su cuenta de Google. Si no, null.
create or replace function private.google_registrant_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email::text from auth.users u
  where u.id = (select auth.uid())
    and exists (select from auth.identities i
      where i.user_id = u.id and i.provider = 'google' and i.email = lower(u.email));
$$;
grant execute on function private.google_registrant_email() to api_writer;

-- 4. ¿Otra clienta ya usa ese celular? Solo un booleano, sin datos de la otra cuenta.
create or replace function private.is_client_phone_taken(phone text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select from public.profile_contacts c
    where c.phone = is_client_phone_taken.phone and c.is_client_phone);
$$;
grant execute on function private.is_client_phone_taken(text) to api_writer;
