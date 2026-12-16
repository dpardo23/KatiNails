import { describe, expect, it } from 'vitest';
import { allocate, cents, fromDecimalText, toDecimalText } from './money.ts';

describe('money', () => {
  it('crea centavos solo con enteros seguros', () => {
    expect(cents(21010)).toBe(21010);
    expect(() => cents(1.5)).toThrow(RangeError);
    expect(() => cents(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });

  it('convierte texto decimal a centavos y vuelta', () => {
    expect(fromDecimalText('210.10')).toBe(21010);
    expect(fromDecimalText('-0.05')).toBe(-5);
    expect(fromDecimalText('-0.00')).toBe(0);
    expect(toDecimalText(cents(21010))).toBe('210.10');
    expect(toDecimalText(cents(-5))).toBe('-0.05');
    expect(toDecimalText(cents(0))).toBe('0.00');
    expect(() => fromDecimalText('210.1')).toThrow(RangeError);
    expect(() => fromDecimalText('1e3')).toThrow(RangeError);
  });

  it('reparte por resto mayor y la suma es el total', () => {
    expect(allocate(cents(1000), [1, 1, 1])).toEqual([334, 333, 333]);
    expect(allocate(cents(-1000), [1, 1, 1])).toEqual([-334, -333, -333]);
    expect(allocate(cents(100), [1, 2])).toEqual([33, 67]);
    expect(allocate(cents(5), [0, 1])).toEqual([0, 5]);
  });

  it('rechaza pesos inválidos', () => {
    expect(() => allocate(cents(1), [])).toThrow(RangeError);
    expect(() => allocate(cents(1), [0, 0])).toThrow(RangeError);
    expect(() => allocate(cents(1), [-1, 2])).toThrow(RangeError);
    expect(() => allocate(cents(1), [0.5])).toThrow(RangeError);
  });
});
