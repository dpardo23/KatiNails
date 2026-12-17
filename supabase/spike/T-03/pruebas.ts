// Spike T-03: pruebas 13, 14, 16, 17 y 18 contra la función spike-secure-api, en local o en staging.
// En local usa los valores de desarrollo; en staging los secretos llegan por variables y nunca se imprimen.
import postgres from 'postgres';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { check, env, finish } from '../T-02/common.ts';

const API = env('API_URL');
const FN = `${API}/functions/v1/spike-secure-api`;
const PUBLISHABLE = env('PUBLISHABLE_KEY');
const SECRET = Deno.env.get('SECRET_KEY') ?? '';
const ORIGIN = Deno.env.get('ORIGIN') ?? 'http://localhost:5173';
const WHERE = Deno.env.get('DONDE') ?? 'local';
// En local, Kong agrega su propio CORS a las funciones: el CORS de la función se mide sin Kong (CORS_URL).
const CORS_BASE = Deno.env.get('CORS_URL') ?? FN;
const db = postgres(env('DB_URL'), { prepare: false, max: 2 });

// --- Utilidades ---
const b32 = (s: string) => {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of s.replace(/=+$/, '')) bits += abc.indexOf(ch).toString(2).padStart(5, '0');
  return new Uint8Array(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
};
const totp = async (secret: string) => {
  const counter = Math.floor(Date.now() / 30000);
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setBigUint64(0, BigInt(counter));
  const key = await crypto.subtle.importKey(
    'raw',
    b32(secret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const o = h[19] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1e6).padStart(6, '0');
};
const b64url = (data: Uint8Array | string) =>
  btoa(typeof data === 'string' ? data : String.fromCharCode(...data))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const part = (token: string, i: number) =>
  JSON.parse(atob(token.split('.')[i].replace(/-/g, '+').replace(/_/g, '/'))) as Record<
    string,
    unknown
  >;

const admin = SECRET ? createClient(API, SECRET, { auth: { persistSession: false } }) : null;
const run = Date.now();
const makeUser = async (name: string, role: string) => {
  const email = `t03-${name}-${run}@example.com`;
  const password = crypto.randomUUID();
  // Sin llave secreta (staging), la usuaria se crea en la base, con la contraseña cifrada con bcrypt.
  let id: string;
  if (admin) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error) throw error;
    id = data.user.id;
  } else {
    id = crypto.randomUUID();
    await db.begin(async (tx) => {
      await tx`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
          raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
          email_change, email_change_token_new)
        values ('00000000-0000-0000-0000-000000000000', ${id}, 'authenticated', 'authenticated', ${email},
          extensions.crypt(${password}, extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')`;
      await tx`insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
        values (${id}, ${id}, ${tx.json({ sub: id, email, email_verified: true })}, 'email', now(), now(), now())`;
    });
  }
  await db.begin((tx) => tx`insert into public.user_roles (user_id, role) values (${id}, ${role})`);
  const client = createClient(API, PUBLISHABLE, { auth: { persistSession: false } });
  const { data: s, error: e } = await client.auth.signInWithPassword({ email, password });
  if (e) throw e;
  return { id, client, token: s.session.access_token };
};
const call = (path: string, init: RequestInit = {}, token?: string) =>
  fetch(`${FN}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
const post = (token: string, key: string, body: unknown, extra: Record<string, string> = {}) =>
  call(
    '/notes',
    { method: 'POST', body: JSON.stringify(body), headers: { 'idempotency-key': key, ...extra } },
    token,
  );
const json = async (r: Response) => {
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: text };
  }
};
const countNotes = async (owner: string) =>
  (
    await db.begin(
      (tx) => tx`select count(*)::int as n from public.spike_notes where owner_id = ${owner}`,
    )
  )[0].n as number;

try {
  const clientA = await makeUser('una', 'client');
  const clientB = await makeUser('otra', 'client');
  const staff = await makeUser('empleada', 'employee');

  // --- 18. verify_jwt = false y CORS ---
  const pre = await fetch(`${CORS_BASE}/notes`, {
    method: 'OPTIONS',
    headers: {
      origin: ORIGIN,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization,content-type,idempotency-key',
    },
  });
  await pre.body?.cancel();
  check(
    '18 · preflight sin Authorization responde',
    pre.status === 204 &&
      pre.headers.get('access-control-allow-origin') === ORIGIN &&
      (pre.headers.get('access-control-allow-headers') ?? '').includes('idempotency-key'),
    `status ${pre.status}`,
  );
  const preBad = await fetch(`${CORS_BASE}/notes`, {
    method: 'OPTIONS',
    headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
  });
  await preBad.body?.cancel();
  check(
    '18 · otro origen no recibe permiso CORS',
    !preBad.headers.get('access-control-allow-origin'),
    `allow-origin ${String(preBad.headers.get('access-control-allow-origin'))}`,
  );

  const hs256 = async () => {
    const claims = part(clientA.token, 1);
    const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const body = b64url(JSON.stringify(claims));
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(Deno.env.get('JWT_SECRET') ?? crypto.randomUUID()),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const sig = new Uint8Array(
      await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${head}.${body}`)),
    );
    return `${head}.${body}.${b64url(sig)}`;
  };
  const tampered = (() => {
    const [h, , s] = clientA.token.split('.');
    return `${h}.${b64url(JSON.stringify({ ...part(clientA.token, 1), sub: clientB.id }))}.${s}`;
  })();
  const rejected: [string, Record<string, string>][] = [
    ['sin encabezados', {}],
    ['solo apikey publicable', { apikey: PUBLISHABLE }],
    ...(SECRET
      ? [['solo apikey secreta', { apikey: SECRET }] as [string, Record<string, string>]]
      : []),
    ...(Deno.env.get('ANON_KEY')
      ? [
          ['Bearer con la llave anon (JWT)', { authorization: `Bearer ${env('ANON_KEY')}` }] as [
            string,
            Record<string, string>,
          ],
        ]
      : []),
    ...(Deno.env.get('SERVICE_ROLE_KEY')
      ? [
          [
            'Bearer con la llave service_role (JWT)',
            { authorization: `Bearer ${env('SERVICE_ROLE_KEY')}` },
          ] as [string, Record<string, string>],
        ]
      : []),
    ...(SECRET
      ? [
          ['Bearer con la llave secreta', { authorization: `Bearer ${SECRET}` }] as [
            string,
            Record<string, string>,
          ],
        ]
      : []),
    ['token HS256 con el secreto viejo', { authorization: `Bearer ${await hs256()}` }],
    ['token con el sub cambiado', { authorization: `Bearer ${tampered}` }],
  ];
  for (const [name, headers] of rejected) {
    const r = await fetch(`${FN}/notes`, { headers });
    const body = await r.text();
    check(`18 · rechaza ${name}`, r.status === 401, `${r.status} ${body}`);
  }
  const ok = await call('/notes', {}, clientA.token);
  await ok.body?.cancel();
  check('18 · sesión real de clienta pasa', ok.status === 200, `status ${ok.status}`);

  // --- 16. Idempotencia ---
  let before = await countNotes(clientA.id);
  const k1 = crypto.randomUUID();
  const seq: { status: number; replay: string | null; body: { id?: string; error?: string } }[] =
    [];
  for (let i = 0; i < 3; i++) {
    const r = await post(clientA.token, k1, { body: 'uno', amount: '150.00' });
    seq.push({
      status: r.status,
      replay: r.headers.get('idempotent-replayed'),
      body: await json(r),
    });
  }
  check(
    '16 · 3 envíos seguidos aplican una vez',
    (await countNotes(clientA.id)) === before + 1 &&
      seq.every((s) => s.status === 201 && s.body.id === seq[0].body.id) &&
      seq[1].replay === 'true',
    JSON.stringify(seq.map((s) => [s.status, s.body.id, s.replay])),
  );

  before = await countNotes(clientA.id);
  const k2 = crypto.randomUUID();
  const par = await Promise.all(
    [0, 1, 2].map(async () => {
      const r = await post(
        clientA.token,
        k2,
        { body: 'dos', amount: '80.00' },
        { 'x-spike-delay-ms': '300' },
      );
      return {
        status: r.status,
        body: await json(r),
        replay: r.headers.get('idempotent-replayed'),
      };
    }),
  );
  const fresh = par.filter((p) => p.status === 201 && !p.replay);
  check(
    '16 · 3 envíos en paralelo aplican una vez',
    (await countNotes(clientA.id)) === before + 1 &&
      fresh.length === 1 &&
      par.every(
        (p) => p.status === 201 || (p.status === 409 && p.body.error === 'request_in_progress'),
      ),
    JSON.stringify(par.map((p) => [p.status, p.body.error ?? p.body.id])),
  );

  const again = await post(clientA.token, k2, { body: 'dos', amount: '80.00' });
  const againBody = await json(again);
  check(
    '16 · al terminar, la misma llave devuelve la respuesta guardada',
    again.status === 201 && againBody.id === fresh[0]?.body.id,
    JSON.stringify(againBody),
  );

  const reused = await post(clientA.token, k1, { body: 'otro', amount: '150.00' });
  const reusedBody = await json(reused);
  check(
    '16 · otro cuerpo con la misma llave da 409',
    reused.status === 409 && reusedBody.error === 'idempotency_key_reused',
    JSON.stringify(reusedBody),
  );

  before = await countNotes(clientA.id);
  const k3 = crypto.randomUUID();
  const failed = await post(
    clientA.token,
    k3,
    { body: 'tres', amount: '10.00' },
    { 'x-spike-fail': '1' },
  );
  await failed.body?.cancel();
  const [st] = await db.begin(
    (tx) => tx`select status from private.command_idempotency where key = ${k3}`,
  );
  const retry = await post(clientA.token, k3, { body: 'tres', amount: '10.00' });
  await retry.body?.cancel();
  check(
    '16 · si falla, queda «failed» y el reintento aplica una vez',
    failed.status === 500 &&
      st.status === 'failed' &&
      retry.status === 201 &&
      (await countNotes(clientA.id)) === before + 1,
    `${failed.status} ${String(st.status)} ${retry.status}`,
  );

  before = await countNotes(clientA.id);
  const k4 = crypto.randomUUID();
  const slow = post(
    clientA.token,
    k4,
    { body: 'cuatro', amount: '20.00' },
    { 'x-spike-delay-ms': '2500' },
  );
  await new Promise((r) => setTimeout(r, 700));
  const busy = await post(clientA.token, k4, { body: 'cuatro', amount: '20.00' });
  const busyBody = await json(busy);
  await db.begin(
    (tx) =>
      tx`update private.command_idempotency set updated_at = now() - interval '6 minutes' where key = ${k4}`,
  );
  const takeover = await post(clientA.token, k4, { body: 'cuatro', amount: '20.00' });
  await takeover.body?.cancel();
  const slowRes = await slow;
  const slowBody = await json(slowRes);
  check(
    '16 · llave en curso da 409; abandonada (más de 5 min) se reintenta y el intento viejo se deshace',
    busy.status === 409 &&
      busyBody.error === 'request_in_progress' &&
      takeover.status === 201 &&
      slowRes.status === 409 &&
      (await countNotes(clientA.id)) === before + 1,
    `${busy.status} ${takeover.status} ${slowRes.status} ${JSON.stringify(slowBody)}`,
  );

  const otherUser = await post(clientB.token, k1, { body: 'uno', amount: '150.00' });
  await otherUser.body?.cancel();
  check(
    '16 · la llave es por usuaria (otra usuaria con la misma llave aplica)',
    otherUser.status === 201,
    `status ${otherUser.status}`,
  );

  const badKey = await post(clientA.token, 'no-es-uuid', { body: 'x', amount: '1.00' });
  await badKey.body?.cancel();
  check('16 · llave que no es UUID v4 da 400', badKey.status === 400, `status ${badKey.status}`);

  const rest = await fetch(`${API}/rest/v1/command_idempotency`, {
    headers: {
      apikey: PUBLISHABLE,
      authorization: `Bearer ${clientA.token}`,
      'accept-profile': 'private',
    },
  });
  check(
    '16 · la tabla de llaves no se alcanza por la API de datos',
    rest.status >= 400,
    `${rest.status} ${await rest.text()}`,
  );

  // --- 17. pg_graphql ---
  const [ext] = await db.begin(
    (tx) => tx`select count(*)::int as n from pg_extension where extname = 'pg_graphql'`,
  );
  const gql = await fetch(`${API}/graphql/v1`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE, 'content-type': 'application/json' },
    body: '{"query":"{__typename}"}',
  });
  const gqlBody = await gql.text();
  check('17 · pg_graphql desactivada', ext.n === 0 && !gqlBody.includes('"data"'), gqlBody);
  const gp = await fetch(`${API}/rest/v1/rpc/graphql`, {
    method: 'POST',
    headers: {
      apikey: PUBLISHABLE,
      'content-profile': 'graphql_public',
      'content-type': 'application/json',
    },
    body: '{}',
  });
  check(
    '17 · graphql_public no está expuesto',
    gp.status === 406 || gp.status === 404,
    `${gp.status} ${await gp.text()}`,
  );

  // --- 14 (ensayo local). 2FA en el servidor ---
  const staffApi = await call('/notes', {}, staff.token);
  const staffApiBody = await json(staffApi);
  check(
    '14 · empleada con aal1: la API responde mfa_required',
    staffApi.status === 403 && staffApiBody.error === 'mfa_required',
    JSON.stringify(staffApiBody),
  );
  const { data: aal1Rows } = await staff.client.from('spike_notes_view').select('id');
  check(
    '14 · empleada con aal1: supabase-js no lee nada',
    (aal1Rows ?? []).length === 0,
    `${(aal1Rows ?? []).length} filas`,
  );

  const { data: enrolled, error: enrollError } = await staff.client.auth.mfa.enroll({
    factorType: 'totp',
  });
  if (enrollError) throw enrollError;
  const { error: verifyError } = await staff.client.auth.mfa.challengeAndVerify({
    factorId: enrolled.id,
    code: await totp(enrolled.totp.secret),
  });
  if (verifyError) throw verifyError;
  const { data: s2 } = await staff.client.auth.getSession();
  const aal2Token = s2.session!.access_token;
  const staffApi2 = await call('/notes', {}, aal2Token);
  const rows2 = (await json(staffApi2)) as unknown[];
  check(
    '14 · empleada con aal2: la API la deja leer',
    staffApi2.status === 200 && rows2.length > 0,
    `status ${staffApi2.status}, ${rows2.length} filas, aal ${String(part(aal2Token, 1).aal)}`,
  );
  const { data: aal2Rows } = await staff.client.from('spike_notes_view').select('id');
  check(
    '14 · empleada con aal2: supabase-js lee',
    (aal2Rows ?? []).length > 0,
    `${(aal2Rows ?? []).length} filas`,
  );

  const jwks = (await (await fetch(`${API}/auth/v1/.well-known/jwks.json`)).json()) as {
    keys: { kid: string; alg: string }[];
  };
  const head = part(clientA.token, 0);
  check(
    `13 · ${WHERE}: la sesión se firma con ES256 y su llave está en el JWKS`,
    head.alg === 'ES256' && jwks.keys.some((k) => k.kid === head.kid && k.alg === 'ES256'),
    `alg ${String(head.alg)}, llaves en el JWKS: ${jwks.keys.map((k) => k.alg).join(', ')}`,
  );
} finally {
  await db.end();
  finish();
}

export type { SupabaseClient };
