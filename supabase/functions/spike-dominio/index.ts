// Spike T-02, prueba 6: la Edge Function usa packages/domain sin copiar código.
import { allocate, cents, toDecimalText } from '../../../packages/domain/src/index.ts';

Deno.serve(() =>
  Response.json({
    deno: Deno.version.deno,
    parts: allocate(cents(1000), [1, 1, 1]).map(toDecimalText),
  }),
);
