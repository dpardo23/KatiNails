// Utilidades del spike T-02: valores de Supabase local (no son secretos: son los de desarrollo).
export const env = (name: string): string => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Falta ${name}`);
  return value;
};

export const results: { test: string; pass: boolean; detail: string }[] = [];
export const check = (test: string, pass: boolean, detail = ''): void => {
  results.push({ test, pass, detail });
  console.log(`${pass ? 'PASA   ' : 'NO PASA'} ${test}${detail ? ` · ${detail}` : ''}`);
};
export const finish = (): void => {
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed} de ${results.length} comprobaciones pasan`);
  if (failed) Deno.exitCode = 1;
};
