-- T-03 · Fase 0, prueba 16: tabla de llaves de idempotencia, por rol.
begin;
select plan(8);
grant api_writer to postgres;
grant usage on schema extensions to api_writer, authenticated;
grant execute on all functions in schema extensions to api_writer, authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'c1@example.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'c2@example.test')
on conflict do nothing;
insert into private.command_idempotency (user_id, key, command, request_hash, status) values
  ('00000000-0000-0000-0000-0000000000c2', '11111111-1111-4111-8111-111111111111', 'create_note', 'h', 'done');

select ok((select relrowsecurity from pg_class where oid = 'private.command_idempotency'::regclass), 'la tabla tiene RLS');
select ok(not has_table_privilege('anon', 'private.command_idempotency', 'select'), 'anon no la lee');
select ok(not has_table_privilege('authenticated', 'private.command_idempotency', 'select'), 'authenticated no la lee');
select ok(not has_table_privilege('api_writer', 'private.command_idempotency', 'delete'), 'api_writer no borra llaves');

-- La API, como la usuaria c1.
set local role api_writer;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated","user_role":"client"}', true);
select is_empty($$ select 1 from private.command_idempotency $$, 'api_writer no ve las llaves de otra usuaria');
select lives_ok($$
  insert into private.command_idempotency (user_id, key, command, request_hash, status)
  values ('00000000-0000-0000-0000-0000000000c1', '22222222-2222-4222-8222-222222222222', 'create_note', 'h', 'in_progress')
$$, 'api_writer guarda una llave propia');
select throws_ok($$
  insert into private.command_idempotency (user_id, key, command, request_hash, status)
  values ('00000000-0000-0000-0000-0000000000c2', '33333333-3333-4333-8333-333333333333', 'create_note', 'h', 'in_progress')
$$, '42501', null, 'api_writer no guarda llaves a nombre de otra usuaria');
update private.command_idempotency set status = 'failed';
reset role;
select is(
  (select status from private.command_idempotency where user_id = '00000000-0000-0000-0000-0000000000c2'),
  'done', 'api_writer no cambia llaves de otra usuaria');
select * from finish();
rollback;
