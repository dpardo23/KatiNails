-- Documentos legales: versiones publicadas, cuál es la vigente y qué le falta aceptar a cada clienta.
-- cspell:ignore attname attnum attrelid relname reloptions tgenabled tgname tgrelid
begin;
select plan(44);
-- postgres no es superusuario: necesita ser miembro para tomar el rol (se deshace con el rollback).
grant api_writer to postgres;

create function pg_temp.act_as(user_id text, user_role text, aal text default 'aal1')
returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', user_id, 'role', 'authenticated', 'user_role', user_role, 'aal', aal)::text, true)
$$;
grant execute on function pg_temp.act_as to public;

-- Va antes de apagar el trigger para limpiar.
select is(
  (select tgenabled::text from pg_trigger
    where tgrelid = 'public.legal_versions'::regclass and tgname = 'legal_versions_immutable'),
  'A', 'HU-CUE-008 · el trigger de las versiones no se salta con session_replication_role');

-- Las versiones que dejó el uso local no cuentan (se deshace con el rollback).
alter table public.legal_versions disable trigger legal_versions_immutable;
delete from public.legal_versions;
alter table public.legal_versions enable always trigger legal_versions_immutable;

create function pg_temp.publish(document text, version text, effective_at timestamptz default now())
returns void language sql as $$
  insert into public.legal_versions (document, version, effective_at, text_sha256, summary)
  values (document, version, effective_at, repeat('a', 64),
    jsonb_build_object('es', array['Cambio ' || version], 'en', array['Change'], 'pt', array['Texto']))
$$;

-- A aceptó las dos primeras versiones; B, las dos y también la nueva; C, ninguna.
insert into public.legal_acceptances (user_id, document, version, locale, device, age_declaration)
select ('00000000-0000-4000-8000-00000000000' || a.suffix)::uuid, a.document, a.version, 'es', '{}', 'adult'
from (values ('a', 'terms', '3.0.0'), ('a', 'privacy', '3.0.0'),
  ('b', 'terms', '3.0.0'), ('b', 'privacy', '3.0.0'), ('b', 'terms', '3.10.0')) a (suffix, document, version);

-- 1. Registro inmutable
select throws_ok(
  format('set local role %I; %s public.legal_acceptances %s', r, c.verb, c.rest),
  '42501', null, format('HU-CUE-008 · Registro inmutable: %s no puede %s', r, c.verb))
from unnest(array['anon', 'authenticated', 'service_role', 'api_writer', 'postgres']) r,
  (values ('update', 'set accepted_at = now()'), ('delete from', '')) c (verb, rest);

-- 2. Cada clienta lee solo lo suyo
set local role authenticated;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a', 'client');
select results_eq(
  'select distinct user_id from public.legal_acceptances',
  $$ values ('00000000-0000-4000-8000-00000000000a'::uuid) $$,
  'HU-CUE-008 · Cada clienta lee solo lo suyo: A solo ve sus aceptaciones');
reset role;
select throws_ok(
  format($$ set local role %I; insert into public.legal_acceptances
    (user_id, document, version, locale, device, age_declaration)
    values ('00000000-0000-4000-8000-00000000000a', 'terms', '3.10.0', 'es', '{}', 'adult') $$, r),
  '42501', 'permission denied for table legal_acceptances',
  format('HU-CUE-008 · Cada clienta lee solo lo suyo: %s no inserta aceptaciones', r))
from unnest(array['anon', 'authenticated']) r;

-- 3. Sin versiones publicadas no hay pendientes
set local role authenticated;
select is_empty('select * from public.my_pending_legal_documents',
  'HU-CUE-008 · sin versiones publicadas no hay documentos pendientes');
reset role;

-- 4. Versiones publicadas: qué se guarda. La 3.9.0 se publica después de la 3.10.0.
select lives_ok($$ select pg_temp.publish(v.document, v.version, v.effective_at) from (values
  ('terms', '3.0.0', now() - interval '3 days'), ('privacy', '3.0.0', now() - interval '3 days'),
  ('terms', '3.10.0', now() - interval '2 days'), ('terms', '3.9.0', now() - interval '1 day'),
  ('terms', '0.0.1234567890123456', now() - interval '4 days')
) v (document, version, effective_at) $$, 'HU-CUE-008 · se publican versiones, sin decir quién');
select throws_ok($$ select pg_temp.publish('terms', '3.0.0') $$, '23505', null,
  'HU-CUE-008 · una versión se publica una sola vez');
select throws_ok(
  format($$ insert into public.legal_versions (document, version, effective_at, text_sha256, summary)
    values (%L, %L, now(), %L, %L) $$, c.document, c.version, c.sha256, c.summary),
  '23514', null, 'HU-CUE-008 · no se publica una versión con ' || c.mistake)
from (values
  ('un documento desconocido', 'cookies', '4.0.0', repeat('a', 64), '{"es":[],"en":[],"pt":[]}'),
  ('un número incompleto', 'terms', '4.0', repeat('a', 64), '{"es":[],"en":[],"pt":[]}'),
  ('un cero a la izquierda en el primer número', 'terms', '04.0.0', repeat('a', 64), '{"es":[],"en":[],"pt":[]}'),
  ('un cero a la izquierda en el segundo', 'terms', '4.01.0', repeat('a', 64), '{"es":[],"en":[],"pt":[]}'),
  ('un cero a la izquierda en el tercero', 'terms', '4.0.01', repeat('a', 64), '{"es":[],"en":[],"pt":[]}'),
  ('un número de 21 caracteres', 'terms', '4.0.12345678901234567', repeat('a', 64), '{"es":[],"en":[],"pt":[]}'),
  ('la huella en mayúsculas', 'terms', '4.0.0', repeat('A', 64), '{"es":[],"en":[],"pt":[]}'),
  ('la huella corta', 'terms', '4.0.0', repeat('a', 63), '{"es":[],"en":[],"pt":[]}'),
  ('un resumen sin portugués', 'terms', '4.0.0', repeat('a', 64), '{"es":[],"en":[]}'),
  ('un resumen con otro idioma', 'terms', '4.0.0', repeat('a', 64), '{"es":[],"en":[],"pt":[],"fr":[]}'),
  ('un resumen que no es lista', 'terms', '4.0.0', repeat('a', 64), '{"es":"Cambio","en":[],"pt":[]}'),
  ('un cambio que no es texto', 'terms', '4.0.0', repeat('a', 64), '{"es":["Cambio",["otro"]],"en":[],"pt":[]}')
) c (mistake, document, version, sha256, summary);

-- 5. Versiones inmutables. A los demás roles les falta el permiso; al dueño lo frena el trigger.
select throws_ok(
  format('%s public.legal_versions %s', c.verb, c.rest), '42501',
  format('legal_versions is immutable: %s rejected', c.operation),
  format('HU-CUE-008 · una versión publicada no cambia: el dueño no puede %s', c.verb))
from (values ('update', 'set effective_at = now()', 'UPDATE'), ('delete from', '', 'DELETE'),
  ('truncate', '', 'TRUNCATE')) c (verb, rest, operation);
select is_empty($$
  select r.name, p.name from unnest(array['anon', 'authenticated', 'service_role', 'api_writer', 'api_login']) r (name),
    unnest(array['insert', 'update', 'delete', 'truncate']) p (name)
  where has_table_privilege(r.name, 'public.legal_versions', p.name)
    or (p.name in ('insert', 'update') and has_any_column_privilege(r.name, 'public.legal_versions', p.name))
$$, 'HU-CUE-008 · ningún rol de la API publica ni cambia versiones');

-- 6. Qué se lee
select set_eq($$
  select r.role, a.attname::text
  from unnest(array['anon', 'authenticated', 'service_role', 'api_writer']) r (role), pg_attribute a
  where a.attrelid = 'public.legal_versions'::regclass and a.attnum > 0
    and has_column_privilege(r.role, a.attrelid, a.attnum, 'select')
$$, $$
  select r.role, c.name from unnest(array['authenticated', 'api_writer']) r (role),
    unnest(array['document', 'version', 'effective_at', 'summary']) c (name)
$$, 'HU-CUE-008 · de una versión no se lee ni la huella ni quién la publicó');
select set_eq($$
  select r.role, v.name
  from unnest(array['anon', 'authenticated', 'service_role', 'api_writer']) r (role),
    unnest(array['current_legal_versions', 'my_pending_legal_documents']) v (name),
    unnest(array['select', 'insert', 'update', 'delete']) p (name)
  where has_table_privilege(r.role, 'public.' || v.name, p.name)
$$, $$
  select r.role, v.name from unnest(array['authenticated', 'api_writer']) r (role),
    unnest(array['current_legal_versions', 'my_pending_legal_documents']) v (name)
$$, 'HU-CUE-008 · las vistas solo las leen authenticated y la API');
select set_eq($$
  select relname::text from pg_class where 'security_invoker=true' = any(reloptions)
    and relname in ('current_legal_versions', 'my_pending_legal_documents')
$$, array['current_legal_versions', 'my_pending_legal_documents'],
  'HU-CUE-008 · las dos vistas leen con los permisos de quien consulta');
select columns_are('public', 'my_pending_legal_documents',
  array['document', 'version', 'effective_at', 'summary'],
  'HU-CUE-008 · un documento pendiente trae solo cuatro datos');

-- 7. La vigente es la versión más alta por número
set local role api_writer;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a', 'client');
select set_eq('select document, version from public.current_legal_versions',
  $$ values ('terms', '3.10.0'), ('privacy', '3.0.0') $$,
  'HU-CUE-008 · la vigente es 3.10.0, no 3.9.0, aunque esta se publicó después');

-- 8. Pendientes de cada una
create function pg_temp.pending_of(suffix text, user_role text default 'client', aal text default 'aal1')
returns text[] language plpgsql as $$
begin
  perform pg_temp.act_as('00000000-0000-4000-8000-00000000000' || suffix, user_role, aal);
  return array(select document || ' ' || version from public.my_pending_legal_documents order by document);
end;
$$;
grant execute on function pg_temp.pending_of to public;
set local role authenticated;
select is(pg_temp.pending_of('a'), array['terms 3.10.0'],
  'HU-CUE-008 · A solo tiene pendiente el documento que cambió, aunque B ya lo aceptó');
select is(pg_temp.pending_of('b'), '{}', 'HU-CUE-008 · B aceptó todo lo vigente: nada pendiente');
select is(pg_temp.pending_of('c'), array['privacy 3.0.0', 'terms 3.10.0'],
  'HU-CUE-008 · una cuenta sin aceptaciones tiene todo pendiente');
select is(pg_temp.pending_of('c', 'employee', 'aal1'), '{}',
  'HU-CUE-008 · el personal sin segundo factor no lee las versiones');
select is(pg_temp.pending_of('c', 'employee', 'aal2'), array['privacy 3.0.0', 'terms 3.10.0'],
  'HU-CUE-008 · el personal con segundo factor sí las lee');
reset role;
-- Quien lea las aceptaciones de todas, como el dueño, también ve solo sus propios pendientes.
select is(pg_temp.pending_of('a'), array['terms 3.10.0'],
  'HU-CUE-008 · los pendientes no dependen de qué aceptaciones ajenas se pueden leer');

select * from finish();
rollback;
