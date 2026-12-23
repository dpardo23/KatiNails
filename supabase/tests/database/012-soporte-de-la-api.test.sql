-- Soporte de la API: hook de alta, outbox, auditoría, idempotencia y límite de uso.
begin;
select plan(38);
grant api_writer to postgres;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@example.test'),
  ('00000000-0000-4000-8000-00000000000b', 'b@example.test');

create function pg_temp.act_as(user_id text, user_role text)
returns void language sql as $$
  select set_config('request.jwt.claims', case when user_id is null then ''
    else jsonb_build_object('sub', user_id, 'user_role', user_role, 'aal', 'aal1')::text end, true)
$$;
grant execute on function pg_temp.act_as to public;
create function pg_temp.sign_up(app_metadata jsonb, user_metadata jsonb default '{}')
returns jsonb language sql as $$
  select private.before_user_created(jsonb_build_object('user', jsonb_build_object(
    'app_metadata', app_metadata, 'user_metadata', user_metadata)))
$$;

-- 1. Hook de alta
select is(pg_temp.sign_up('{"provider":"email","origin":"api"}'), '{}',
  'HU-CUE-001 · el hook deja pasar el alta de la API');
select is(pg_temp.sign_up('{"provider":"google"}'), '{}',
  'HU-CUE-001 · el hook deja pasar el alta con Google');
select is(pg_temp.sign_up(metadata, spoofed),
  '{"error":{"http_code":403,"message":"Registro solo por la API"}}', 'HU-CUE-001 · el hook rechaza ' || title)
from (values
  ('el alta directa con correo', '{"provider":"email"}'::jsonb, '{}'::jsonb),
  ('un origen que manda el teléfono', '{"provider":"email"}', '{"origin":"api","provider":"google"}'),
  ('un origen desconocido', '{"provider":"phone","origin":"app"}', '{}'),
  ('un alta sin datos', null, '{}')) c (title, metadata, spoofed);
select results_eq($$
  select r.name from unnest(array['anon', 'authenticated', 'service_role', 'api_writer', 'api_login',
    'supabase_auth_admin']) r (name)
  where has_function_privilege(r.name, 'private.before_user_created(jsonb)', 'execute')
$$, $$ values ('supabase_auth_admin') $$, 'HU-CUE-001 · solo Auth ejecuta el hook');

-- 2. Outbox
set local role api_writer;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a', 'client');
select lives_ok($$ insert into public.outbox (event, payload)
  values ('email_verification_requested', '{"email":"a@example.test"}') $$,
  'HU-CUE-001 · la API deja un evento en el outbox');
select throws_ok('select 1 from public.outbox', '42501', null, 'HU-CUE-001 · la API no lee el outbox');
select throws_ok($$ insert into public.outbox (event, payload, dispatch_nonce) values ('x', '{}', 'x') $$,
  '42501', null, 'HU-CUE-001 · la API no elige el valor de un solo uso');
reset role;
select is((select octet_length(dispatch_nonce) from public.outbox
  where payload ->> 'email' = 'a@example.test'), 32,
  'HU-CUE-001 · cada evento nace con 32 bytes al azar');

-- 3. Auditoría
set local role api_writer;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a', 'client');
select lives_ok($$ select private.record_audit('account_registered', 'account',
  '00000000-0000-4000-8000-00000000000a', 'req-1', '{"type":"mobile"}', '{"channel":"email"}') $$,
  'HU-CUE-001 · la API registra en la auditoría');
select throws_ok($$ insert into public.audit_log (actor_type, action, entity_type)
  values ('client', 'x', 'x') $$, '42501', null, 'HU-CUE-001 · nadie inserta directo en la auditoría');
select throws_ok('select 1 from public.audit_log', '42501', null, 'HU-CUE-001 · la API no lee la auditoría');
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a', 'backup');
select throws_ok($$ select private.record_audit('x', 'x', 'x', 'x') $$, '42501', null,
  'HU-CUE-001 · un rol que no es de una persona no registra');
select pg_temp.act_as(null, null);
select lives_ok($$ select private.record_audit('cleanup', 'account', null, 'req-2') $$,
  'HU-CUE-001 · sin persona, el actor es el sistema');
reset role;
select results_eq($$
  select actor_type, actor_id::text, actor_role, action, entity_id, request_id, device ->> 'type',
    details ->> 'channel', occurred_at = received_at from public.audit_log
  where request_id in ('req-1', 'req-2') order by id
$$, $$ values
  ('client', '00000000-0000-4000-8000-00000000000a', 'client', 'account_registered',
    '00000000-0000-4000-8000-00000000000a', 'req-1', 'mobile', 'email', true),
  ('system', null, null, 'cleanup', null, 'req-2', null, null, true)
$$, 'HU-CUE-001 · la auditoría guarda quién, qué, cuándo y desde dónde');
select throws_ok(c.command, '42501', null, 'HU-CUE-001 · la auditoría es inmutable: ' || c.command)
from (values ('update public.audit_log set action = action'), ('delete from public.audit_log'),
  ('truncate public.audit_log')) c (command);

-- 4. Idempotencia
set local role api_writer;
select pg_temp.act_as('00000000-0000-4000-8000-00000000000a', 'client');
insert into private.command_idempotency (user_id, command, key, request_hash) values
  ('00000000-0000-4000-8000-00000000000a', 'x', '00000000-0000-4000-8000-000000000001', 'h');
select throws_ok($$ insert into private.command_idempotency (user_id, command, key, request_hash)
  values ('00000000-0000-4000-8000-00000000000b', 'x', '00000000-0000-4000-8000-000000000002', 'h') $$,
  '42501', null, 'HU-CUE-001 · nadie guarda una llave a nombre de otra persona');
select pg_temp.act_as('00000000-0000-4000-8000-00000000000b', 'client');
select is_empty('select 1 from private.command_idempotency',
  'HU-CUE-001 · la llave de otra persona no se ve');
select is_empty($$ update private.command_idempotency set status = 'failed' returning id $$,
  'HU-CUE-001 · ni se cambia');
select pg_temp.act_as(null, null);
select is_empty('select 1 from private.command_idempotency where user_id is not null',
  'HU-CUE-001 · un comando público tampoco ve las llaves de una persona');
insert into private.command_idempotency (command, key, request_hash)
  values ('register', '00000000-0000-4000-8000-000000000001', 'h');
select throws_ok($$ insert into private.command_idempotency (command, key, request_hash)
  values ('register', '00000000-0000-4000-8000-000000000001', 'h') $$,
  '23505', null, 'HU-CUE-001 · una llave sin persona tampoco se repite');
select isnt_empty($$ update private.command_idempotency
  set status = 'done', response_status = 201, response = 'cifrado', updated_at = now()
  where key = '00000000-0000-4000-8000-000000000001' returning id $$,
  'HU-CUE-001 · un comando público cierra su llave');
select throws_ok('update private.command_idempotency set request_hash = request_hash', '42501', null,
  'HU-CUE-001 · la huella del pedido no cambia');

-- 5. Límite de uso. "a" y "b" son dos huellas.
reset role;
create function pg_temp.hit(bucket text) returns integer language sql as
  $$ select private.consume_rate_limit(repeat(bucket, 64), 2, 60) $$;
grant execute on function pg_temp.hit to public;
set local role api_writer;
select results_eq($$ select pg_temp.hit('a') from generate_series(1, 2) $$, $$ values (0), (0) $$,
  'HU-CUE-001 · los intentos dentro del límite pasan');
select ok(pg_temp.hit('a') between 59 and 60, 'HU-CUE-001 · el siguiente espera los segundos que faltan');
select is(pg_temp.hit('b'), 0, 'HU-CUE-001 · cada huella lleva su propia cuenta');
select throws_ok($$ select private.consume_rate_limit('ana@correo.com', 2, 60) $$, '23514', null,
  'HU-CUE-001 · un correo en claro no se guarda');
select throws_ok('select 1 from private.rate_limit_hits', '42501', null,
  'HU-CUE-001 · la API no lee los intentos');
reset role;
select is((select count(*) from private.rate_limit_hits where bucket = repeat('a', 64)), 2::bigint,
  'HU-CUE-001 · un intento rechazado no se registra');
-- Envejece un intento: la ventana se desliza y deja un lugar.
update private.rate_limit_hits set created_at = created_at - interval '61 seconds'
  where id = (select min(id) from private.rate_limit_hits where bucket = repeat('a', 64));
select is(pg_temp.hit('a'), 0, 'HU-CUE-001 · al vencer un intento, se libera su lugar');
select is((select count(*) from private.rate_limit_hits where bucket = repeat('a', 64)), 2::bigint,
  'HU-CUE-001 · los intentos vencidos se borran');
select throws_ok($$ select private.consume_rate_limit(repeat('c', 64), 2, 86401) $$, '22023', null,
  'HU-CUE-001 · una ventana no pasa de 24 horas');
-- Contadores que nadie volvió a usar: 150 más viejos que cualquier otro y uno de 23 horas.
insert into private.rate_limit_hits (bucket, created_at)
  select repeat('d', 64), timestamptz '2000-01-01' from generate_series(1, 150)
  union all select repeat('e', 64), now() - interval '23 hours';
select pg_temp.hit('c');
select is((select count(*) from private.rate_limit_hits where bucket = repeat('d', 64)), 50::bigint,
  'HU-CUE-001 · cada llamada borra hasta 100 intentos viejos de cualquier huella');
select pg_temp.hit('c');
select results_eq($$ select count(*) filter (where bucket = repeat('d', 64)),
  count(*) filter (where bucket = repeat('e', 64)) from private.rate_limit_hits $$,
  $$ values (0::bigint, 1::bigint) $$, 'HU-CUE-001 · y no toca los de menos de 24 horas');

select * from finish();
rollback;
