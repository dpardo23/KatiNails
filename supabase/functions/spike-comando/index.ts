// Spike T-02, pruebas 4 y 5: un comando típico (como reservar) por el pooler, con rol, claims y outbox.
// Solo para staging durante la prueba; pide una llave propia y se borra al terminar.
import postgres from 'npm:postgres@3.4.10';

const sql = postgres(Deno.env.get('DATABASE_URL')!, { prepare: false, max: 1 });
const key = Deno.env.get('SPIKE_KEY') ?? '';

Deno.serve(async (req) => {
  if (!key || req.headers.get('x-spike-key') !== key)
    return new Response('no autorizado', { status: 401 });
  const { sub } = (await req.json()) as { sub: string };
  const start = performance.now();
  const id = await sql.begin(async (tx) => {
    await tx`set local role api_writer`;
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub, role: 'authenticated' })}, true)`;
    const [mine] =
      await tx`select count(*)::int as n from public.spike_notes where owner_id = ${sub}`;
    const [note] =
      await tx`insert into public.spike_notes (body, amount) values (${`reserva ${String(mine.n)}`}, '150.00') returning id`;
    await tx`insert into public.outbox (event, payload) values ('reserva.creada', ${tx.json({ note: note.id })})`;
    return note.id as number;
  });
  return Response.json({ id, db_ms: Math.round(performance.now() - start) });
});
