import postgres from 'postgres';
const v = Deno.env.get('V')!;
const sql = postgres(Deno.env.get('API_DATABASE_URL')!, { prepare: false, max: 1 });
const q = () =>
  v === 'param'
    ? sql`select current_user as r, ${1}::int as n`
    : v === 'setting'
      ? sql`select coalesce(current_setting('request.jwt.claims', true), '') as c`
      : v === 'simple'
        ? sql`select current_user as r`.simple()
        : sql`select current_user as r`;
await Promise.all(Array.from({ length: 6 }, () => q()));
console.log(v, 'ok');
await sql.end();
