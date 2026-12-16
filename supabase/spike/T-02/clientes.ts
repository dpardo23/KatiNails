// Pruebas 3, 9, 10 y 12 (parte supabase-js) con Supabase local.
import { createClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import { check, env, finish } from './common.ts';

const url = env('SUPABASE_URL');
const publishable = env('SUPABASE_PUBLISHABLE_KEY');
const secret = env('SUPABASE_SECRET_KEY');
const db = postgres(env('DB_URL'), { prepare: false, max: 1 });
const admin = createClient(url, secret, { auth: { persistSession: false } });

const decode = (jwt: string) =>
  JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));

// Usuaria de prueba con su rol.
const email = `clienta-${crypto.randomUUID()}@example.test`;
const password = crypto.randomUUID();
const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (created.error) throw created.error;
const userId = created.data.user.id;
await db`insert into public.user_roles values (${userId}, 'client')`;
await db`insert into public.spike_notes (owner_id, body, amount) values (${userId}, 'propia', '210.10')`;

const client = createClient(url, publishable, { auth: { persistSession: false } });
const signed = await client.auth.signInWithPassword({ email, password });
if (signed.error) throw signed.error;
const claims = decode(signed.data.session!.access_token);

// Prueba 9
check(
  '9 · el hook pone el rol en el JWT al iniciar sesión',
  claims.user_role === 'client',
  `user_role = ${claims.user_role}`,
);
check('9 · el JWT trae aal', typeof claims.aal === 'string', `aal = ${claims.aal}`);

// Prueba 3: toda escritura directa falla con la sesión de la clienta.
const ins = await client.from('spike_notes').insert({ body: 'x', amount: 1 });
check('3 · insert directo falla', ins.error !== null, ins.error?.code ?? 'sin error');
const upd = await client.from('spike_notes').update({ body: 'x' }).eq('owner_id', userId).select();
check(
  '3 · update directo falla',
  upd.error !== null,
  upd.error?.code ?? `filas = ${upd.data?.length}`,
);
const del = await client.from('spike_notes').delete().eq('owner_id', userId).select();
check(
  '3 · delete directo falla',
  del.error !== null,
  del.error?.code ?? `filas = ${del.data?.length}`,
);
const rpc = await client.rpc('spike_write', { note: 'x' });
check('3 · RPC de escritura falla', rpc.error !== null, rpc.error?.code ?? 'sin error');
const ownRole = await client.from('user_roles').insert({ user_id: userId, role: 'admin' });
check('3 · no se puede darse otro rol', ownRole.error !== null, ownRole.error?.code ?? 'sin error');
const [{ count }] =
  await db`select count(*)::int as count from public.spike_notes where owner_id = ${userId}`;
check('3 · la base no cambió', count === 1, `notas = ${count}`);

// Prueba 12 (supabase-js): el monto llega como texto exacto desde la vista.
const view = await client.from('spike_notes_view').select('amount');
check(
  '12 · supabase-js lee el monto como texto',
  view.data?.[0]?.amount === '210.10',
  `amount = ${JSON.stringify(view.data?.[0]?.amount)}`,
);
const table = await client.from('spike_notes').select('amount');
check(
  '12 · sin la vista, PostgREST entrega número (por eso la vista)',
  typeof table.data?.[0]?.amount === 'number',
  `tipo = ${typeof table.data?.[0]?.amount}`,
);

// Prueba 10: enlace firmado de subida emitido con la llave secreta; sin política de insert en storage.objects.
const bucket = 'spike-privado';
await admin.storage.createBucket(bucket, { public: false }).catch(() => undefined);
const [{ policies }] =
  await db`select count(*)::int as policies from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd in ('INSERT', 'ALL')`;
check(
  '10 · storage.objects no tiene políticas de insert',
  policies === 0,
  `políticas = ${policies}`,
);
const direct = await client.storage.from(bucket).upload(`${userId}/directo.txt`, new Blob(['x']));
check('10 · la clienta no sube directo', direct.error !== null, direct.error?.message ?? 'subió');
const path = `${userId}/comprobante.txt`;
const signedUpload = await admin.storage.from(bucket).createSignedUploadUrl(path);
if (signedUpload.error) throw signedUpload.error;
const viaToken = await client.storage
  .from(bucket)
  .uploadToSignedUrl(path, signedUpload.data.token, new Blob(['comprobante']));
check(
  '10 · la clienta sube con el enlace firmado',
  viaToken.error === null,
  viaToken.error?.message ?? 'subió',
);
const again = await client.storage
  .from(bucket)
  .uploadToSignedUrl(path, signedUpload.data.token, new Blob(['otro']));
check(
  '10 · el enlace no sirve para pisar el archivo',
  again.error !== null,
  again.error?.message ?? 'pisó',
);

await db`delete from public.spike_notes where owner_id = ${userId}`;
await admin.storage.from(bucket).remove([path]);
await admin.auth.admin.deleteUser(userId);
await db.end();
finish();
