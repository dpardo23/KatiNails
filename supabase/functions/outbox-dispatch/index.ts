// Spike T-02, prueba 8: recibe un evento del outbox y lo marca enviado.
import postgres from 'npm:postgres@3.4.10';

const token = Deno.env.get('OUTBOX_DISPATCH_TOKEN') ?? '';
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 1 });
const encoder = new TextEncoder();

// Comparación en tiempo constante: compara los hash, que tienen el mismo largo.
const sameToken = async (given: string): Promise<boolean> => {
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(given)),
    crypto.subtle.digest('SHA-256', encoder.encode(token)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return token.length > 0 && diff === 0;
};

Deno.serve(async (req) => {
  const auth = req.headers.get('Authorization') ?? '';
  if (!(await sameToken(auth.replace(/^Bearer /, ''))))
    return new Response('no autorizado', { status: 401 });
  const { outbox_id } = await req.json();
  if (Deno.env.get('FALLAR') === '1') return new Response('falla simulada', { status: 503 });
  await sql.begin(async (tx) => {
    await tx`update public.outbox set sent_at = now() where id = ${outbox_id} and sent_at is null`;
  });
  return Response.json({ ok: true });
});
