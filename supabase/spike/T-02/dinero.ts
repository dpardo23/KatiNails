// Prueba 6 (dominio desde Deno) y prueba 12 (dinero: postgres.js y propiedades).
import fc from 'fast-check';
import postgres from 'postgres';
import {
  allocate,
  cents,
  fromDecimalText,
  toDecimalText,
} from '../../../packages/domain/src/index.ts';
import { check, env, finish } from './common.ts';

check(
  '6 · Deno importa packages/domain con extensión .ts, sin copiar código',
  typeof allocate === 'function',
);

const property = (name: string, prop: fc.IPropertyWithHooks<unknown> | fc.IProperty<unknown>) => {
  try {
    fc.assert(prop, { numRuns: 2000 });
    check(name, true, '2000 casos');
  } catch (error) {
    check(name, false, String(error).split('\n')[0]);
  }
};

const maxCents = 9_999_999_999; // numeric(12,2)
const amount = fc.integer({ min: -maxCents, max: maxCents });

property(
  '12 · texto → centavos → texto da el mismo texto',
  fc.property(amount, (n) => {
    const text = toDecimalText(cents(n));
    return toDecimalText(fromDecimalText(text)) === text && fromDecimalText(text) === n;
  }),
);
property(
  '12 · la suma de las partes de un reparto es el total',
  fc.property(
    amount,
    fc
      .array(fc.integer({ min: 0, max: 10_000 }), { minLength: 1, maxLength: 12 })
      .filter((w) => w.some((x) => x > 0)),
    (n, weights) => allocate(cents(n), weights).reduce((a, b) => a + b, 0) === n,
  ),
);
property(
  '12 · lo retenido más lo devuelto es lo pagado',
  fc.property(
    fc.integer({ min: 0, max: maxCents }),
    fc.integer({ min: 0, max: 10_000 }),
    (paid, retainedBp) => {
      const [retained, refunded] = allocate(cents(paid), [retainedBp, 10_000 - retainedBp]);
      return retained + refunded === paid;
    },
  ),
);
property(
  '12 · ningún resultado deja de ser entero seguro',
  fc.property(
    amount,
    fc
      .array(fc.integer({ min: 0, max: 10_000 }), { minLength: 1, maxLength: 12 })
      .filter((w) => w.some((x) => x > 0)),
    (n, weights) => allocate(cents(n), weights).every((p) => Number.isSafeInteger(p)),
  ),
);

// Ida y vuelta por Postgres con postgres.js: numeric llega como texto.
const sql = postgres(env('DB_URL'), { prepare: false, max: 1 });
const samples = fc.sample(amount, 500).concat([0, 1, -1, 1001, maxCents, -maxCents]);
let mismatches = 0;
let types = new Set<string>();
await sql.begin(async (tx) => {
  for (const n of samples) {
    const [row] = await tx`select ${toDecimalText(cents(n))}::numeric(12,2) as amount`;
    types.add(typeof row.amount);
    if (fromDecimalText(row.amount) !== n) mismatches++;
  }
});
check(
  '12 · postgres.js entrega numeric como texto',
  types.size === 1 && types.has('string'),
  [...types].join(','),
);
check(
  '12 · ida y vuelta numeric ↔ centavos sin pérdida (506 montos)',
  mismatches === 0,
  `${mismatches} diferencias`,
);
await sql.end();
finish();
