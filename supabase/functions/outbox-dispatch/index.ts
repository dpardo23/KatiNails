// Spike T-02, prueba 8 con ADR-0065: procesa un evento si el valor de un solo uso coincide con su fila.
import postgres from 'npm:postgres@3.4.10';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 1 });
const encoder = new TextEncoder();

// Comparación en tiempo constante: compara los hash, que tienen el mismo largo.
const same = async (a: string, b: string): Promise<boolean> => {
  const [x, y] = (
    await Promise.all([
      crypto.subtle.digest('SHA-256', encoder.encode(a)),
      crypto.subtle.digest('SHA-256', encoder.encode(b)),
    ])
  ).map((d) => new Uint8Array(d));
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
};

Deno.serve(async (req) => {
  const body = (await req.json().catch(() => ({}))) as { outbox_id?: unknown; nonce?: unknown };
  if (typeof body.outbox_id !== 'number' || typeof body.nonce !== 'string')
    return new Response('pedido inválido', { status: 400 });
  if (Deno.env.get('FALLAR') === '1') return new Response('falla simulada', { status: 503 });
  const done = await sql.begin(async (tx) => {
    const [row] =
      await tx`select dispatch_nonce from public.outbox where id = ${body.outbox_id} and sent_at is null for update`;
    if (!row?.dispatch_nonce || !(await same(row.dispatch_nonce, body.nonce as string)))
      return false;
    await tx`update public.outbox set sent_at = now(), dispatch_nonce = null where id = ${body.outbox_id}`;
    return true;
  });
  return done ? Response.json({ ok: true }) : new Response('no autorizado', { status: 401 });
});
