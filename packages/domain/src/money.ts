// Spike T-02: dinero en centavos enteros. Solo este módulo crea valores Cents.
export type Cents = number & { readonly __brand: 'Cents' };

export const cents = (value: number): Cents => {
  if (!Number.isSafeInteger(value))
    throw new RangeError('El monto no es un entero seguro de centavos');
  return value as Cents;
};

const DECIMAL = /^(-?)(\d+)\.(\d{2})$/;

// "210.10" → 21010, partiendo la cadena (sin parseFloat).
export const fromDecimalText = (text: string): Cents => {
  const match = DECIMAL.exec(text);
  if (!match) throw new RangeError('Monto con formato inválido');
  const [, sign, units, decimals] = match;
  const value = Number(units) * 100 + Number(decimals);
  return cents(sign === '-' && value !== 0 ? -value : value);
};

// 21010 → "210.10"
export const toDecimalText = (amount: Cents): string => {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  return `${sign}${String(Math.trunc(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
};

// Reparto por resto mayor: la suma de las partes es siempre el total.
export const allocate = (total: Cents, weights: readonly number[]): Cents[] => {
  if (weights.length === 0 || weights.some((w) => !Number.isSafeInteger(w) || w < 0)) {
    throw new RangeError('Pesos inválidos');
  }
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) throw new RangeError('Los pesos no pueden sumar cero');
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const raw = weights.map((w, index) => {
    const exact = BigInt(abs) * BigInt(w);
    const floor = exact / BigInt(sum);
    return { index, floor: Number(floor), remainder: Number(exact % BigInt(sum)) };
  });
  let left = abs - raw.reduce((a, p) => a + p.floor, 0);
  const order = [...raw].sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const part of order) {
    if (left === 0) break;
    part.floor += 1;
    left -= 1;
  }
  return raw.map((p) => cents(sign * p.floor));
};
