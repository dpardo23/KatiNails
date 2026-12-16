import postgres from 'postgres';
const mode = Deno.env.get('MODE') ?? 'seq';
const sql = postgres(Deno.env.get('API_DATABASE_URL')!, {
  prepare: false,
  max: Number(Deno.env.get('MAX') ?? 1),
});
const tx = (i: number) =>
  sql.begin(async (t) => {
    await t`set local role api_writer`;
    const [r] = await t`select ${i}::int as i`;
    return r.i;
  });
const plain = (i: number) => sql`select ${i}::int as i`.then((r) => r[0].i);
const n = 20;
const t0 = performance.now();
if (mode === 'seq') {
  for (let i = 0; i < n; i++) {
    await tx(i);
    await plain(i);
  }
}
if (mode === 'par-tx') await Promise.all(Array.from({ length: n }, (_, i) => tx(i)));
if (mode === 'par-plain') await Promise.all(Array.from({ length: n }, (_, i) => plain(i)));
if (mode === 'par-mix')
  await Promise.all(
    Array.from({ length: n }, async (_, i) => {
      await tx(i);
      await plain(i);
    }),
  );
console.log(mode, 'ok', Math.round(performance.now() - t0), 'ms');
await sql.end();
