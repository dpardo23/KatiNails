-- Versiones publicadas de los documentos legales, cuál es la vigente y qué le falta aceptar a cada una.
-- Publicar es de HU-AJU-013: ningún rol de la API escribe aquí todavía.
-- La migración corre en una sola transacción.
-- squawk-ignore-file prefer-robust-stmts

set lock_timeout = '5s';
set statement_timeout = '60s';

-- 1. Versiones: prueba de qué texto aceptó cada clienta, inmutable
create table public.legal_versions (
  document text not null check (document in ('terms', 'privacy')),
  -- Sin ceros a la izquierda: "3.01.0" empataría con "3.1.0". El máximo es el del contrato de la API.
  version text not null check (
    version ~ '^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*)){2}$' and char_length(version) <= 20
  ),
  effective_at timestamptz not null,
  text_sha256 text not null check (text_sha256 ~ '^[0-9a-f]{64}$'),
  -- Una lista de textos por idioma, y ninguna clave más.
  summary jsonb not null check (
    summary ?& array['es', 'en', 'pt']
    and summary - array['es', 'en', 'pt'] = '{}'
    and not summary @? 'strict $.* ? (@.type() != "array")'
    and not summary @? 'strict $.*[*] ? (@.type() != "string")'
  ),
  -- Null: la publicó una tarea, no una persona. Sin llave foránea: la versión sobrevive a la cuenta,
  -- y borrar la cuenta no puede cambiar una fila inmutable.
  published_by uuid,
  primary key (document, version)
);

create trigger legal_versions_immutable
  before update or delete or truncate on public.legal_versions
  for each statement execute function private.reject_change();
-- "always": tampoco se salta con session_replication_role = replica.
alter table public.legal_versions enable always trigger legal_versions_immutable;

-- 2. Única definición de "vigente": la versión más alta de cada documento. Se compara por números:
-- como texto, 3.9.0 sería mayor que 3.10.0. numeric no se desborda.
create view public.current_legal_versions with (security_invoker = true) as
  select distinct on (document) document, version, effective_at, summary
  from public.legal_versions
  order by document, string_to_array(version, '.')::numeric[] desc;

-- 3. Las vigentes que la persona de la sesión no aceptó. La condición sobre user_id no sobra: un rol
-- que lea aceptaciones ajenas no debe contarlas como propias.
create view public.my_pending_legal_documents with (security_invoker = true) as
  select v.document, v.version, v.effective_at, v.summary
  from public.current_legal_versions v
  where not exists (
    select from public.legal_acceptances a
    where a.user_id = (select auth.uid()) and a.document = v.document and a.version = v.version
  );

-- 4. Permisos. service_role salta RLS: tampoco entra aquí.
revoke all on public.legal_versions, public.current_legal_versions, public.my_pending_legal_documents
  from service_role;
-- Por columna: la huella y quién publicó no se leen. api_writer hereda estas lecturas de authenticated.
grant select (document, version, effective_at, summary) on public.legal_versions to authenticated;
grant select on public.current_legal_versions, public.my_pending_legal_documents to authenticated;

-- 5. RLS
alter table public.legal_versions enable row level security;

create policy "published_versions_read" on public.legal_versions
  for select to authenticated using (true);

-- El personal necesita el segundo factor, como en las demás tablas.
create policy "staff_requires_aal2" on public.legal_versions
  as restrictive to authenticated, api_writer
  using (((select auth.jwt()) ->> 'user_role') = 'client' or ((select auth.jwt()) ->> 'aal') = 'aal2');
