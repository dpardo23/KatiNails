// Spike T-03 (pruebas 14, 16 y 18): verificación del JWT con jose, 2FA del personal,
// CORS e idempotencia de los comandos. La base solo se usa dentro de transacciones.
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import postgres from 'postgres';

const env = (name: string): string => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
};

const issuer = env('JWT_ISSUER');
const jwksUrl = Deno.env.get('JWKS_URL') ?? `${env('SUPABASE_URL')}/auth/v1/.well-known/jwks.json`;
const jwks = createRemoteJWKSet(new URL(jwksUrl));
const allowedOrigins = env('ALLOWED_ORIGINS').split(',');
const sql = postgres(env('DATABASE_URL'), { prepare: false, max: 4 });

type Claims = JWTPayload & { sub: string; role: string; aal?: string; user_role?: string | null };
type Vars = { claims: Claims };
type Tx = postgres.TransactionSql;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STAFF = new Set(['employee', 'admin']);

const error = (c: Context, status: 400 | 401 | 403 | 409 | 500, code: string) =>
  c.json({ error: code }, status);

export const app = new Hono<{ Variables: Vars }>().basePath('/spike-secure-api');

app.use(
  cors({
    origin: (origin) => (allowedOrigins.includes(origin) ? origin : null),
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: [
      'authorization',
      'content-type',
      'idempotency-key',
      'x-region',
      'apikey',
      'x-client-info',
    ],
    maxAge: 600,
  }),
);

// Solo una sesión de usuario firmada con ES256 pasa; las llaves de API no.
app.use(async (c, next) => {
  const header = c.req.header('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return error(c, 401, 'missing_token');
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, jwks, {
      algorithms: ['ES256'],
      issuer,
      audience: 'authenticated',
      requiredClaims: ['sub', 'exp', 'role'],
    }));
  } catch {
    return error(c, 401, 'invalid_token');
  }
  if (payload.role !== 'authenticated') return error(c, 401, 'invalid_token');
  const claims = payload as Claims;
  if (!claims.user_role) return error(c, 403, 'no_role');
  if (STAFF.has(claims.user_role) && claims.aal !== 'aal2') return error(c, 403, 'mfa_required');
  c.set('claims', claims);
  await next();
});

const asUser = async (tx: Tx, claims: Claims) => {
  await tx`set local role api_writer`;
  await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
};

const sha256 = async (text: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

app.get('/notes', async (c) => {
  const claims = c.get('claims');
  const rows = await sql.begin(async (tx) => {
    await asUser(tx, claims);
    return tx`select id, body, amount::text as amount from public.spike_notes order by id`;
  });
  return c.json(rows);
});

class LostClaim extends Error {}

app.post('/notes', async (c) => {
  const claims = c.get('claims');
  const key = c.req.header('idempotency-key') ?? '';
  if (!UUID_V4.test(key)) return error(c, 400, 'invalid_idempotency_key');
  const raw = await c.req.text();
  let input: { body?: unknown; amount?: unknown };
  try {
    input = JSON.parse(raw) as typeof input;
  } catch {
    return error(c, 400, 'invalid_body');
  }
  if (typeof input.body !== 'string' || typeof input.amount !== 'string')
    return error(c, 400, 'invalid_body');
  const command = 'create_note';
  const hash = await sha256(raw);

  // 1. La llave, en su propia transacción.
  const claim = await sql.begin(async (tx) => {
    await asUser(tx, claims);
    const [taken] = await tx<{ attempt: string }[]>`
      insert into private.command_idempotency (user_id, key, command, request_hash, status)
      values (${claims.sub}, ${key}, ${command}, ${hash}, 'in_progress')
      on conflict (user_id, key) do update
        set status = 'in_progress', attempt = gen_random_uuid(), updated_at = now()
        where command_idempotency.command = excluded.command
          and command_idempotency.request_hash = excluded.request_hash
          and (command_idempotency.status = 'failed'
               or (command_idempotency.status = 'in_progress'
                   and command_idempotency.updated_at < now() - interval '5 minutes'))
      returning attempt`;
    if (taken) return { attempt: taken.attempt };
    const [row] = await tx<
      {
        command: string;
        request_hash: string;
        status: string;
        response: unknown;
        response_status: number;
      }[]
    >`
      select command, request_hash, status, response, response_status
      from private.command_idempotency where user_id = ${claims.sub} and key = ${key}`;
    return { row };
  });

  if ('row' in claim) {
    const { row } = claim;
    if (!row || row.command !== command || row.request_hash !== hash)
      return error(c, 409, 'idempotency_key_reused');
    if (row.status === 'done') {
      c.header('idempotent-replayed', 'true');
      return c.json(row.response, row.response_status as 201);
    }
    return error(c, 409, 'request_in_progress');
  }

  // 2. Efecto y llave en «done», juntos. Si otro intento tomó la llave, se deshace todo.
  const delay = Number(c.req.header('x-spike-delay-ms') ?? 0);
  const fail = c.req.header('x-spike-fail') === '1';
  try {
    const response = await sql.begin(async (tx) => {
      await asUser(tx, claims);
      const [note] = await tx<{ id: number }[]>`
        insert into public.spike_notes (body, amount) values (${input.body as string}, ${input.amount as string})
        returning id`;
      if (fail) throw new Error('spike failure');
      if (delay) await new Promise((r) => setTimeout(r, delay));
      const body = { id: note.id };
      const done = await tx`
        update private.command_idempotency
        set status = 'done', response = ${tx.json(body)}, response_status = 201, updated_at = now()
        where user_id = ${claims.sub} and key = ${key} and attempt = ${claim.attempt} and status = 'in_progress'
        returning 1`;
      if (!done.length) throw new LostClaim();
      return body;
    });
    return c.json(response, 201);
  } catch (e) {
    if (e instanceof LostClaim) return error(c, 409, 'request_in_progress');
    await sql.begin(async (tx) => {
      await asUser(tx, claims);
      await tx`
        update private.command_idempotency set status = 'failed', updated_at = now()
        where user_id = ${claims.sub} and key = ${key} and attempt = ${claim.attempt}`;
    });
    return error(c, 500, 'command_failed');
  }
});

Deno.serve(app.fetch);
