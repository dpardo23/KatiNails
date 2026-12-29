-- Continuar con Google: la base vincula la cuenta de Google antes de que Auth abra la sesión.
-- Con la identidad ya guardada, Auth entra por el id de Google y no compara correos.
-- La migración corre en una sola transacción y su índice es de una tabla nueva.
-- cspell:ignore pkey reauthentication webauthn
-- squawk-ignore-file prefer-robust-stmts, require-concurrent-index-creation

set lock_timeout = '5s';
set statement_timeout = '60s';

-- 1. Permiso de cada id de Google para abrir una sesión. Lo da la API, después de revisar la cuenta.
create table private.google_sign_ins (
  google_sub text primary key,
  -- Null: el correo no tenía cuenta. Al borrar la usuaria se borra su permiso, nunca queda en null.
  account_id uuid references auth.users (id) on delete cascade,
  -- La toma sigue pendiente hasta que la API entrega la sesión. No vence.
  claim_pending boolean not null,
  -- '-infinity': sin permiso
  authorized_at timestamptz not null
);
create index google_sign_ins_account_id_idx on private.google_sign_ins (account_id);
-- Sin políticas ni permisos: solo la usan las funciones de abajo.
alter table private.google_sign_ins enable row level security;

-- 2. Cuenta de un token de Google ya verificado por la API. Sin filas: no hay ninguna cuenta.
--   linked:  la cuenta queda como estaba, con Google vinculado.
--   claimed: no consta que la cuenta sea suya; quien entra con Google empieza con accesos nuevos.
--   blocked: no se vincula y no cambia nada.
--   in_progress: hay un registro en curso con ese correo; no cambia nada.
create function private.link_google_account(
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
  needs_claim boolean;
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
  returning g.claim_pending and g.account_id = found_id into is_pending;

  if found_id is null then
    -- Un perfil sin activar todavía no tiene usuaria. Y Auth también compara el correo guardado en
    -- cada identidad, que puede no ser el de su cuenta.
    if has_profile
      or exists (select from auth.identities i where i.email = lower(google_email)) then
      return query select null::uuid, null::text, 'blocked', has_profile;
      return;
    end if;
    insert into private.google_sign_ins as g (google_sub, account_id, claim_pending, authorized_at)
    values (link_google_account.google_sub, null, false, clock_timestamp())
    on conflict on constraint google_sign_ins_pkey do update set
      account_id = null, claim_pending = false, authorized_at = excluded.authorized_at;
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
  needs_claim := is_unproven or coalesce(is_pending, false);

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
    where u.id = found_id;
    -- Los refresh tokens se borran con su sesión, y los códigos de recuperación, con su factor.
    delete from auth.sessions s where s.user_id = found_id;
    delete from auth.mfa_factors f where f.user_id = found_id;
    delete from auth.webauthn_credentials w where w.user_id = found_id;
    delete from auth.webauthn_challenges w where w.user_id = found_id;
    delete from auth.one_time_tokens t where t.user_id = found_id;
    delete from auth.flow_state f where f.user_id = found_id;
    delete from auth.identities i where i.user_id = found_id
      and (i.provider, i.provider_id) is distinct from ('google', link_google_account.google_sub);
    delete from private.google_sign_ins g
    where g.account_id = found_id and g.google_sub <> link_google_account.google_sub;
    update public.profile_contacts c set email_verified_at = now()
    where c.profile_id = account.profile_id and c.email_verified_at is null;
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
  insert into private.google_sign_ins as g (google_sub, account_id, claim_pending, authorized_at)
  values (link_google_account.google_sub, found_id, needs_claim, clock_timestamp())
  on conflict on constraint google_sign_ins_pkey do update set
    account_id = excluded.account_id, claim_pending = excluded.claim_pending,
    authorized_at = excluded.authorized_at;

  state := case when needs_claim then 'claimed' else 'linked' end;
  return next;
end;
$$;
grant execute on function private.link_google_account(text, text, text) to api_writer;

-- 3. La API ya tiene la sesión: la toma terminó. La fila queda, porque puede haber otro inicio a la
-- vez con el mismo id de Google.
create function private.finish_google_sign_in(google_sub text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.google_sign_ins g set claim_pending = false
  where g.google_sub = finish_google_sign_in.google_sub;
  -- De a poco, los permisos viejos. Salta los que otra llamada ya tomó.
  delete from private.google_sign_ins where google_sign_ins.google_sub = any (array(
    select g.google_sub from private.google_sign_ins g
    where not g.claim_pending and g.authorized_at < now() - interval '1 hour'
    order by g.authorized_at limit 100
    for update skip locked));
$$;
grant execute on function private.finish_google_sign_in(text) to api_writer;

-- 4. ¿La API permitió hace menos de un minuto que esta usuaria entre con Google?
create function private.has_google_permit(account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select from auth.identities i
    join private.google_sign_ins g on g.google_sub = i.provider_id
    where i.provider = 'google' and i.user_id = has_google_permit.account_id
      and g.authorized_at > now() - interval '1 minute'
      and (g.account_id = i.user_id or (
        -- Permiso para un correo sin cuenta: solo sirve a una usuaria que nace con ese id de Google.
        g.account_id is null
        and exists (select from auth.users u
          where u.id = i.user_id and coalesce(u.encrypted_password, '') = '')
        and not exists (select from public.profiles p where p.user_id = i.user_id)
        and not exists (select from auth.identities other
          where other.user_id = i.user_id and other.id <> i.id)))
  );
$$;
grant execute on function private.has_google_permit(uuid) to supabase_auth_admin;

-- 5. Hook de Auth: el mismo de antes, y además una sesión de Google se abre solo con permiso.
-- El método sale del evento y no de `amr`, que al renovar sigue diciendo oauth. Va en plpgsql: los
-- demás métodos nunca llegan a la función del permiso, ni siquiera para revisar si pueden usarla.
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if event ->> 'authentication_method' = 'oauth' then
    if not private.has_google_permit((event ->> 'user_id')::uuid) then
      return jsonb_build_object(
        'error', jsonb_build_object('http_code', 403, 'message', 'No se pudo iniciar la sesión'));
    end if;
  end if;
  return jsonb_set(event, '{claims}', (event -> 'claims') - 'user_role' || coalesce(
    (select jsonb_build_object('user_role', r.role) from public.user_roles r
      where r.user_id = (event ->> 'user_id')::uuid),
    '{}'));
end;
$$;

-- 6. El correo de Auth no cambia: todavía ningún comando de la API lo hace.
create trigger users_email_never_changes
  before update on auth.users
  for each row when (
    new.email is distinct from old.email
    or (new.email_change <> '' and new.email_change is distinct from old.email_change)
  )
  execute function private.reject_change();

-- 7. Una cuenta que nace con Google es de clienta. Va en la misma transacción que el alta: el primer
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
