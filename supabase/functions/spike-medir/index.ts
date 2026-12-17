// Spike T-02, prueba 5: mide spike-comando desde la misma región, sin la red de quien llama.
const key = Deno.env.get('SPIKE_KEY') ?? '';
const target = `${Deno.env.get('SUPABASE_URL') ?? ''}/functions/v1/spike-comando`;

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (error) {
    return Response.json({ error: String(error) }, { status: 500 });
  }
});

async function handle(req: Request): Promise<Response> {
  if (!key || req.headers.get('x-spike-key') !== key)
    return new Response('no autorizado', { status: 401 });
  const call = async () => {
    const t0 = performance.now();
    const res = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-spike-key': key, 'x-region': 'sa-east-1' },
      body: JSON.stringify({ sub: '00000000-0000-0000-0000-00000000000b' }),
    });
    const body = (await res.json()) as { db_ms: number };
    return { ms: performance.now() - t0, db: body.db_ms, ok: res.status === 200 };
  };
  for (let i = 0; i < 5; i++) await call();
  const runs = [];
  for (let i = 0; i < 50; i++) runs.push(await call());
  const p = (xs: number[], q: number) =>
    [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * q) - 1];
  const ms = runs.map((r) => r.ms);
  return Response.json({
    ok: runs.every((r) => r.ok),
    p50: Math.round(p(ms, 0.5)),
    p95: Math.round(p(ms, 0.95)),
    db_p95: p(
      runs.map((r) => r.db),
      0.95,
    ),
    region: Deno.env.get('SB_REGION') ?? null,
  });
}
