// Spike T-03 en staging: monta y desmonta lo que necesitan las pruebas.
// Uso: MODO=montar|graphql|desmontar deno run … preparar.ts. Los secretos llegan por variables y nunca se imprimen.
// En montar escribe en SALIDA (archivo 600) las variables que usa ../pruebas.ts.
import postgres from 'postgres';
import { check, env, finish } from '../../T-02/common.ts';

const token = env('SUPABASE_ACCESS_TOKEN');
const ref = env('SUPABASE_PROJECT_REF');
const mode = env('MODO');
const state = env('ESTADO'); // archivo con la configuración de Auth previa, para restaurarla

const api = async (path: string, init: RequestInit = {}) => {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...init.headers,
    },
  });
  if (!res.ok)
    throw new Error(`Management API ${init.method ?? 'GET'} ${path}: HTTP ${String(res.status)}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
};

const poolers = (await api('/config/database/pooler')) as {
  db_host: string;
  database_type: string;
}[];
const host = poolers.find((p) => p.database_type === 'PRIMARY')?.db_host ?? poolers[0].db_host;
const enc = encodeURIComponent;
const adminUrl = `postgresql://postgres.${ref}:${enc(env('SUPABASE_DB_PASSWORD'))}@${host}:5432/postgres`;
const admin = postgres(adminUrl, { prepare: false, max: 1, onnotice: () => {} });
const here = new URL('.', import.meta.url);
const HOOK = ['hook_custom_access_token_enabled', 'hook_custom_access_token_uri'] as const;

// Verificador SCRAM-SHA-256 armado aquí: la contraseña nunca viaja a Postgres en texto plano.
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));
const scram = async (password: string) => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 4096;
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const salted = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    256,
  );
  const hmacKey = await crypto.subtle.importKey(
    'raw',
    salted,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sign = (text: string) =>
    crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(text));
  const stored = await crypto.subtle.digest('SHA-256', await sign('Client Key'));
  const server = await sign('Server Key');
  return `SCRAM-SHA-256$${String(iterations)}:${b64(salt)}$${b64(stored)}:${b64(server)}`;
};

try {
  if (mode === 'montar') {
    const [{ exists }] = await admin.begin(
      (tx) => tx`select exists (select 1 from pg_roles where rolname = 'api_writer') as exists`,
    );
    if (exists) throw new Error('api_writer ya existe en staging: correr MODO=desmontar primero');
    await admin.begin(async (tx) => {
      await tx.unsafe(await Deno.readTextFile(new URL('montar.sql', here)));
    });
    // Contraseña nueva, solo de esta prueba: Postgres recibe su verificador, nunca el texto.
    const password = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    const verifier = await scram(password);
    await admin.begin((tx) => tx.unsafe(`alter role api_login password '${verifier}'`));

    const auth = (await api('/config/auth')) as Record<string, unknown>;
    await Deno.writeTextFile(
      state,
      JSON.stringify(Object.fromEntries(HOOK.map((k) => [k, auth[k] ?? null]))),
      { mode: 0o600 },
    );
    await api('/config/auth', {
      method: 'PATCH',
      body: JSON.stringify({
        hook_custom_access_token_enabled: true,
        hook_custom_access_token_uri: 'pg-functions://postgres/public/custom_access_token_hook',
      }),
    }).catch(() =>
      console.log('hook: el token no puede cambiar Auth; hay que activarlo en el panel'),
    );

    const origin = env('ORIGIN');
    await api('/secrets', {
      method: 'POST',
      body: JSON.stringify([
        {
          name: 'DATABASE_URL',
          value: `postgresql://api_login.${ref}:${password}@${host}:6543/postgres`,
        },
        { name: 'JWT_ISSUER', value: `https://${ref}.supabase.co/auth/v1` },
        { name: 'ALLOWED_ORIGINS', value: origin },
      ]),
    });

    const keys = ((await api('/api-keys?reveal=true').catch(() => [])) ?? []) as {
      name: string;
      type: string;
      api_key: string;
    }[];
    const pick = (fn: (k: { name: string; type: string }) => boolean) =>
      keys.find(fn)?.api_key ?? '';
    const out = {
      API_URL: `https://${ref}.supabase.co`,
      DB_URL: adminUrl,
      PUBLISHABLE_KEY: pick((k) => k.type === 'publishable') || env('PUBLISHABLE_KEY'),
      SECRET_KEY: pick((k) => k.type === 'secret'),
      ANON_KEY: pick((k) => k.type === 'legacy' && k.name === 'anon'),
      SERVICE_ROLE_KEY: pick((k) => k.type === 'legacy' && k.name === 'service_role'),
    };
    const lines = Object.entries(out)
      .filter(([, v]) => v)
      .map(([k, v]) => `export ${k}='${v.replace(/'/g, "'\\''")}'`);
    await Deno.writeTextFile(env('SALIDA'), `${lines.join('\n')}\n`, { mode: 0o600 });
    console.log(
      `montado; llaves para las pruebas: ${Object.entries(out)
        .filter(([, v]) => v)
        .map(([k]) => k)
        .join(', ')}`,
    );
  }

  if (mode === 'graphql') {
    const before = await admin.begin(
      (tx) => tx`select extname from pg_extension where extname = 'pg_graphql'`,
    );
    const rest = (await api('/postgrest')) as { db_schema: string };
    console.log(
      `antes: pg_graphql ${before.length ? 'instalada' : 'no instalada'}; esquemas expuestos: ${rest.db_schema}`,
    );
    if (before.length) await admin.begin((tx) => tx`drop extension pg_graphql`);
    if (rest.db_schema.replace(/\s/g, '') !== 'public')
      await api('/postgrest', { method: 'PATCH', body: JSON.stringify({ db_schema: 'public' }) });
    const after = await admin.begin(
      (tx) => tx`select extname from pg_extension where extname = 'pg_graphql'`,
    );
    const rest2 = (await api('/postgrest')) as { db_schema: string };
    check(
      '17 · staging: pg_graphql desactivada y solo public expuesto',
      after.length === 0 && rest2.db_schema.replace(/\s/g, '') === 'public',
      `esquemas: ${rest2.db_schema}`,
    );
  }

  if (mode === 'desmontar') {
    await admin.begin((tx) => tx.unsafe(Deno.readTextFileSync(new URL('desmontar.sql', here))));
    const mine = ((await api('/secrets')) as { name: string }[])
      .map((s) => s.name)
      .filter((n) => ['DATABASE_URL', 'JWT_ISSUER', 'ALLOWED_ORIGINS'].includes(n));
    if (mine.length) await api('/secrets', { method: 'DELETE', body: JSON.stringify(mine) });
    let previous: Record<string, unknown> = { hook_custom_access_token_enabled: false };
    try {
      previous = JSON.parse(await Deno.readTextFile(state)) as Record<string, unknown>;
    } catch {
      /* sin estado guardado: se apaga el hook */
    }
    await api('/config/auth', { method: 'PATCH', body: JSON.stringify(previous) }).catch(() =>
      console.log(`hook: restaurar a mano en el panel (antes: ${JSON.stringify(previous)})`),
    );
    const [{ n, t }] = await admin.begin(
      (tx) => tx`select
        (select count(*)::int from pg_roles where rolname in ('api_login', 'api_writer')) as n,
        (select count(*)::int from information_schema.tables where table_schema in ('public', 'private')) as t`,
    );
    const secrets = (await api('/secrets')) as { name: string }[];
    const left = secrets.filter((s) =>
      ['DATABASE_URL', 'JWT_ISSUER', 'ALLOWED_ORIGINS'].includes(s.name),
    );
    check(
      'limpieza · sin roles, tablas ni secretos de prueba',
      n === 0 && t === 0 && left.length === 0,
      `roles ${String(n)}, tablas ${String(t)}, secretos ${String(left.length)}`,
    );
  }
} finally {
  await admin.end();
  finish();
}
