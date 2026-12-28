-- Fallos al iniciar sesión: solo la API lee y cambia los contadores.
begin;
select plan(14);
-- postgres no es superusuario: necesita ser miembro para tomar el rol (se deshace con el rollback).
grant api_writer to postgres;

-- "a" y "b" son dos huellas. La tabla puede traer otras filas: cada prueba mira solo las suyas.
insert into private.sign_in_failures (bucket, failures, last_failed_at)
  values (repeat('a', 64), 1, now());

-- 1. Sin pasar por la API no hay acceso. El mensaje distingue el permiso de la política.
create temporary view attempts as select * from (values
  (1, 'leer', 'select 1 from private.sign_in_failures'),
  (2, 'insertar', $$ insert into private.sign_in_failures (bucket, failures, last_failed_at)
    values (repeat('b', 64), 1, now()) $$),
  (3, 'cambiar', 'update private.sign_in_failures set failures = 1'),
  (4, 'borrar', 'delete from private.sign_in_failures')) a (position, title, command);
grant select on attempts to public;

set local role anon;
select throws_ok(command, '42501', 'permission denied for table sign_in_failures',
  'HU-CUE-003 · Contadores fuera del alcance de la app: anon no puede ' || title)
from attempts order by position;
reset role;
set local role authenticated;
select throws_ok(command, '42501', 'permission denied for table sign_in_failures',
  'HU-CUE-003 · Contadores fuera del alcance de la app: authenticated no puede ' || title)
from attempts order by position;
reset role;

-- 2. La API
set local role api_writer;
select lives_ok($$ insert into private.sign_in_failures (bucket, failures, last_failed_at)
  values (repeat('b', 64), 1, now()) $$, 'HU-CUE-003 · la API anota el primer fallo');
select results_eq($$ insert into private.sign_in_failures as f (bucket, failures, last_failed_at)
  values (repeat('b', 64), 1, now())
  on conflict (bucket) do update set failures = f.failures + 1, last_failed_at = excluded.last_failed_at
  returning failures $$, $$ values (2) $$, 'HU-CUE-003 · la API suma un fallo a la misma huella');
select results_eq($$ delete from private.sign_in_failures where bucket = repeat('b', 64)
  returning failures $$, $$ values (2) $$, 'HU-CUE-003 · la API borra un contador');
select results_eq($$ select failures from private.sign_in_failures
  where bucket in (repeat('a', 64), repeat('b', 64)) $$, $$ values (1) $$,
  'HU-CUE-003 · la API lee los contadores, y borrar uno no toca los demás');

-- 3. Valores que la base no acepta
select throws_ok($$ insert into private.sign_in_failures (bucket, failures, last_failed_at)
  values ('ana@correo.com', 1, now()) $$, '23514', null,
  'HU-CUE-003 · un correo en claro no se guarda');
select throws_ok($$ insert into private.sign_in_failures (bucket, failures, last_failed_at)
  values (repeat('b', 64), 0, now()) $$, '23514', null,
  'HU-CUE-003 · un contador empieza en 1');

select * from finish();
rollback;
