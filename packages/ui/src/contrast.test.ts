import { describe, expect, test } from 'vitest';
import { contrastRatio, readVariables, resolveVariable, toLinearRgb } from './contrast.ts';

describe('contrastRatio', () => {
  test('RNF-UI-002 · negro sobre blanco da 21:1 y un color consigo mismo da 1:1', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#824B2B', '#824B2B')).toBeCloseTo(1, 5);
  });

  test('RNF-UI-002 · da lo mismo en cualquier orden', () => {
    expect(contrastRatio('#FFFFFF', '#767676')).toBeCloseTo(contrastRatio('#767676', '#FFFFFF'));
  });

  test('RNF-UI-002 · el gris #767676 sobre blanco es el mínimo conocido de 4,5:1', () => {
    expect(contrastRatio('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
  });

  test('RNF-UI-002 · OKLCH y su hexadecimal dan el mismo contraste', () => {
    expect(contrastRatio('oklch(47.0% 0.087 50)', '#FFFFFF')).toBeCloseTo(
      contrastRatio('#824B2B', '#FFFFFF'),
      1,
    );
  });
});

describe('toLinearRgb', () => {
  test('RNF-UI-002 · rechaza un color que no entiende', () => {
    expect(() => toLinearRgb('red')).toThrow('Color no soportado: red');
  });

  test('RNF-UI-002 · recorta lo que queda fuera de sRGB', () => {
    for (const channel of toLinearRgb('oklch(70% 0.4 150)')) {
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
  });
});

describe('variables del tema', () => {
  const css = `
    /* --comentada: #000000; */
    --a: #FFFFFF;
    --b: var(--a);
    --c: var(--b);
    --loop: var(--loop);
  `;
  const variables = readVariables(css);

  test('RNF-UI-002 · ignora los comentarios y sigue cada var()', () => {
    expect(variables.has('comentada')).toBe(false);
    expect(resolveVariable(variables, 'c')).toBe('#FFFFFF');
  });

  test('RNF-UI-002 · un comentario sin cerrar se descarta hasta el final', () => {
    expect([...readVariables('--a: #FFFFFF; /* --b: #000000;').keys()]).toEqual(['a']);
  });

  test('RNF-UI-002 · un texto largo de comentarios abiertos se lee rápido', () => {
    const start = performance.now();
    readVariables(`/*${'a/*'.repeat(50_000)}`);
    expect(performance.now() - start).toBeLessThan(200);
  });

  test('RNF-UI-002 · avisa si falta una variable o si se llama a sí misma', () => {
    expect(() => resolveVariable(variables, 'nada')).toThrow('Falta la variable --nada');
    expect(() => resolveVariable(variables, 'loop')).toThrow('Variable circular: --loop');
  });
});
