// Pruebas 1 y 2: api_login por el pooler en modo transacción, rol y claims locales a la transacción.
import postgres from 'postgres';
import { check, env, finish } from './common.ts';

const url = env('API_DATABASE_URL');
const sql = postgres(url, { prepare: false, max: Number(Deno.env.get('MAX') ?? 1) });
const users = ['00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'];

const asUser = (sub: string) =>
  sql.begin(async (tx) => {
    await tx`set local role api_writer`;
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub, role: 'authenticated', user_role: 'client', aal: 'aal1' })}, true)`;
    await tx`select set_config('request.jwt.claim.sub', ${sub}, true)`;
    const [row] = await tx`select auth.uid()::text as uid, current_user as role`;
    return row as { uid: string; role: string };
  });

// Prueba 1
const [who] = await sql`select current_user as role, ${1}::int as n`;
check(
  '1 · api_login conecta por el pooler (6543, modo transacción)',
  who.role === 'api_login',
  `current_user = ${who.role}`,
);
const one = await asUser(users[0]);
check(
  '1 · abre transacciones y hace SET ROLE api_writer',
  one.role === 'api_writer',
  `rol dentro = ${one.role}`,
);

// Prueba 2: 50 solicitudes alternadas en paralelo, más lecturas fuera de transacción entre medio.
const runs = await Promise.all(
  Array.from({ length: Number(Deno.env.get('N') ?? 50) }, async (_, i) => {
    const sub = users[i % 2];
    const got = await asUser(sub);
    // Con parámetro: Supavisor 2.9 cuelga consultas sueltas sin parámetros en fila (ver aislar3.ts).
    const [outside] =
      await sql`select current_user as role, coalesce(current_setting('request.jwt.claims', true), '') as claims, ${i}::int as n`;
    return { sub, got, outside };
  }),
);
const wrongUid = runs.filter((r) => r.got.uid !== r.sub).length;
const leaked = runs.filter((r) => r.outside.role !== 'api_login' || r.outside.claims !== '').length;
check(
  '2 · auth.uid() devuelve la usuaria correcta en 50 solicitudes alternadas',
  wrongUid === 0,
  `${wrongUid} con otra usuaria`,
);
check(
  '2 · fuera de la transacción no queda rol ni claims',
  leaked === 0,
  `${leaked} conexiones con restos`,
);

// Escritura propia y ajena con api_writer
const ownInsert = await sql
  .begin(async (tx) => {
    await tx`set local role api_writer`;
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: users[0], role: 'authenticated', user_role: 'client', aal: 'aal1' })}, true)`;
    await tx`insert into public.spike_notes (body, amount) values ('por la API', '15.50')`;
    return true;
  })
  .catch(() => false);
check('2 · api_writer inserta con los claims de la usuaria', ownInsert);
const foreign = await sql
  .begin(async (tx) => {
    await tx`set local role api_writer`;
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: users[0], role: 'authenticated', user_role: 'client', aal: 'aal1' })}, true)`;
    await tx`insert into public.spike_notes (owner_id, body, amount) values (${users[1]}, 'ajena', '1.00')`;
  })
  .then(() => 'insertó')
  .catch((e: { code?: string }) => e.code ?? 'error');
check(
  '2 · api_writer no inserta filas de otra usuaria (RLS)',
  foreign === '42501',
  `resultado = ${foreign}`,
);

await sql.end();
finish();
