// Spike T-02 en staging: pruebas 1, 2 (repetida), 4, 5, 8 y 11, y el cuelgue de Supavisor.
// Uso: MODO=montar|probar|desmontar deno run … pruebas.ts (los secretos llegan por variables, nunca se imprimen).
import postgres from 'postgres';
import { check, env, finish } from '../common.ts';

const token = env('SUPABASE_ACCESS_TOKEN');
const ref = env('SUPABASE_PROJECT_REF');
const mode = env('MODO');
const api = async (path: string) => {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Management API ${path}: HTTP ${String(res.status)}`);
  return res.json();
};

const project = await api('');
const poolers = (await api('/config/database/pooler')) as {
  db_host: string;
  pool_mode: string;
  database_type: string;
}[];
const host = poolers.find((p) => p.database_type === 'PRIMARY')?.db_host ?? poolers[0].db_host;
console.log(`proyecto en ${project.region}; pooler ${host}`);

const enc = encodeURIComponent;
const admin = postgres(
  `postgresql://postgres.${ref}:${enc(env('SUPABASE_DB_PASSWORD'))}@${host}:5432/postgres`,
  { prepare: false, max: 1, onnotice: () => {} },
);
const here = new URL('.', import.meta.url);

if (mode === 'montar') {
  const [{ exists }] =
    await admin`select exists (select 1 from pg_roles where rolname = 'api_writer') as exists`;
  if (exists) throw new Error('api_writer ya existe en staging: correr MODO=desmontar primero');
  const ext = await admin`select extname from pg_extension where extname in ('pg_net', 'pg_cron')`;
  console.log(`extensiones antes: ${ext.map((e) => e.extname).join(', ') || 'ninguna'}`);
  await admin.unsafe(await Deno.readTextFile(new URL('montar.sql', here)));
  await admin.unsafe(
    `alter role api_login password '${env('API_LOGIN_PASSWORD').replace(/'/g, "''")}'`,
  );
  await admin`insert into private.settings values ('outbox_dispatch_url', ${`https://${ref}.supabase.co/functions/v1/outbox-dispatch`})`;
  await admin`insert into auth.users (id, email, aud, role) values
    ('00000000-0000-0000-0000-00000000000a', 'a@spike.example.test', 'authenticated', 'authenticated'),
    ('00000000-0000-0000-0000-00000000000b', 'b@spike.example.test', 'authenticated', 'authenticated')`;
  console.log('montado');
}

if (mode === 'desmontar') {
  await admin.unsafe(await Deno.readTextFile(new URL('desmontar.sql', here)));
  const [{ n }] =
    await admin`select count(*)::int as n from pg_roles where rolname in ('api_login', 'api_writer', 'system_jobs', 'backup_reader')`;
  const [{ t }] =
    await admin`select count(*)::int as t from information_schema.tables where table_schema in ('public', 'private')`;
  check(
    'limpieza · sin roles ni tablas de prueba',
    n === 0 && t === 0,
    `roles = ${String(n)}, tablas = ${String(t)}`,
  );
}

if (mode === 'probar') {
  const apiUrl = `postgresql://api_login.${ref}:${enc(env('API_LOGIN_PASSWORD'))}@${host}:6543/postgres`;
  const sql = postgres(apiUrl, { prepare: false, max: 1 });
  const users = ['00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'];
  const claims = (sub: string) => JSON.stringify({ sub, role: 'authenticated' });

  // Prueba 1
  const [who] = await sql`select current_user as role, ${1}::int as n`;
  check(
    '1 · api_login conecta por el pooler de staging (6543, transacción)',
    who.role === 'api_login',
    `usuario api_login.<ref>`,
  );
  const inside = await sql.begin(async (tx) => {
    await tx`set local role api_writer`;
    const [r] = await tx`select current_user as role`;
    return r.role as string;
  });
  check('1 · abre transacciones y hace SET ROLE api_writer', inside === 'api_writer');

  // Prueba 2 repetida en la nube
  const runs = await Promise.all(
    Array.from({ length: 50 }, async (_, i) => {
      const sub = users[i % 2];
      const uid = await sql.begin(async (tx) => {
        await tx`set local role api_writer`;
        await tx`select set_config('request.jwt.claims', ${claims(sub)}, true)`;
        const [r] = await tx`select auth.uid()::text as uid`;
        return r.uid as string;
      });
      const [out] =
        await sql`select current_user as role, coalesce(current_setting('request.jwt.claims', true), '') as c, ${i}::int as n`;
      return uid === sub && out.role === 'api_login' && out.c === '';
    }),
  );
  check(
    '2 · 50 solicitudes alternadas en staging sin mezclar usuarias',
    runs.every(Boolean),
    `${String(runs.filter((r) => !r).length)} mal`,
  );

  // Cuelgue de Supavisor: consultas sueltas sin parámetros en fila, en una conexión aparte.
  const probe = postgres(apiUrl, { prepare: false, max: 1 });
  const hang = await Promise.race([
    Promise.all(Array.from({ length: 6 }, () => probe`select current_user as r`)).then(
      () => 'responde',
    ),
    new Promise<string>((resolve) => setTimeout(() => resolve('se cuelga'), 15_000)),
  ]);
  void probe.end({ timeout: 1 }).catch(() => undefined);
  check('Supavisor de la nube con consultas sueltas sin parámetros', true, hang);

  // Prueba 11
  const [p] = await admin`select
    has_schema_privilege('api_login', 'net', 'usage') as login_net,
    has_table_privilege('api_login', 'net.http_request_queue', 'select') as login_queue,
    has_schema_privilege('backup_reader', 'net', 'usage') as backup_net`;
  check(
    '11 · el esquema net sigue abierto a todos en staging (igual que en local)',
    p.login_net && p.login_queue && p.backup_net,
    `api_login usa net = ${String(p.login_net)}, lee la cola = ${String(p.login_queue)}`,
  );
  const [v] =
    await admin`select count(*)::int as n from pg_proc where prosrc ilike '%net.http_%' and prosrc ilike '%vault.%'
    and pronamespace not in ('net'::regnamespace, 'vault'::regnamespace)`;
  check('11 · nada que llame a pg_net lee Vault (ADR-0065)', v.n === 0);

  // Prueba 8: evento por la API, pg_net en el plan Free, outbox-dispatch desplegada.
  await sql.begin(async (tx) => {
    await tx`set local role api_writer`;
    await tx`select set_config('request.jwt.claims', ${claims(users[0])}, true)`;
    await tx`insert into public.outbox (event, payload) values ('spike.staging', '{}')`;
  });
  let sent = false;
  for (let i = 0; i < 30 && !sent; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const [row] =
      await admin`select sent_at is not null as sent from public.outbox where event = 'spike.staging'`;
    sent = row.sent;
  }
  const [resp] =
    await admin`select r.status_code from public.outbox o join net._http_response r on r.id = o.last_request_id where o.event = 'spike.staging'`;
  check(
    '8 · pg_net en el plan Free entrega el evento a outbox-dispatch',
    sent,
    `HTTP ${String(resp?.status_code)}`,
  );

  // Pruebas 4 y 5: comando típico por la Edge Function.
  const fn = `https://${ref}.supabase.co/functions/v1/spike-comando`;
  const call = async () => {
    const t0 = performance.now();
    const res = await fetch(fn, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-spike-key': env('SPIKE_KEY'),
        'x-region': project.region,
      },
      body: JSON.stringify({ sub: users[1] }),
    });
    const body = await res.json();
    return {
      ms: performance.now() - t0,
      status: res.status,
      region: res.headers.get('x-sb-edge-region'),
      db: body.db_ms as number,
    };
  };
  const cold = await call();
  check(
    '4 · x-region fija la región: x-sb-edge-region = región del proyecto',
    cold.region === project.region,
    `${String(cold.region)} vs ${String(project.region)}`,
  );
  for (let i = 0; i < 5; i++) await call();
  const warm: { ms: number; db: number; status: number }[] = [];
  for (let i = 0; i < 50; i++) warm.push(await call());
  const p95 = (xs: number[]) => xs.sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1];
  const total = p95(warm.map((w) => w.ms));
  const db = p95(warm.map((w) => w.db));
  check(
    '5 · 50 comandos en caliente sin errores',
    warm.every((w) => w.status === 200),
  );
  check(
    '5 · p95 en caliente < 300 ms (medido desde aquí, con la red)',
    total < 300,
    `p95 total ${Math.round(total)} ms; base ${String(db)} ms; arranque en frío ${Math.round(cold.ms)} ms`,
  );

  // Los 56 eventos del comando también salen.
  await new Promise((r) => setTimeout(r, 10_000));
  const [o] =
    await admin`select count(*) filter (where sent_at is not null)::int as ok, count(*)::int as total from public.outbox where event = 'reserva.creada'`;
  check(
    '8 · los eventos de los 56 comandos salen por pg_net',
    o.ok === o.total,
    `${String(o.ok)} de ${String(o.total)}`,
  );
  await sql.end();
}

await admin.end();
finish();
