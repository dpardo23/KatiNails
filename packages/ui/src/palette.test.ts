// Cada color por función cumple su contraste mínimo (WCAG 2.2).
import css from '@katinails/config/tailwind.css?raw';
import { describe, expect, test } from 'vitest';
import { contrastRatio, readVariables, resolveVariable } from './contrast.ts';

const variables = readVariables(css);
const color = (name: string) => resolveVariable(variables, `color-${name}`);

/** Texto: 4,5:1. Bordes de campos, íconos y lo elegido: 3:1 (WCAG 2.2, 1.4.3 y 1.4.11). */
const TEXT = 4.5;
const GRAPHIC = 3;

/** Luz, croma y tono de un color OKLCH del tema. */
function oklch(name: string) {
  const [lightness = NaN, chroma = NaN, hue = NaN] = (color(name).match(/[\d.]+/g) ?? []).map(
    Number,
  );
  return { lightness, chroma, hue };
}

/** Distancia entre dos colores en OKLab, de 0 a 100: desde 8 se distinguen a simple vista. */
function distance(first: string, second: string): number {
  const [x, y] = [first, second].map((name) => {
    const { lightness, chroma, hue } = oklch(name);
    const angle = (hue * Math.PI) / 180;
    return [lightness, 100 * chroma * Math.cos(angle), 100 * chroma * Math.sin(angle)];
  });
  return Math.hypot(...(x ?? []).map((value, axis) => value - (y?.[axis] ?? NaN)));
}

const SCALES = ['neutral', 'brand', 'gold', 'danger', 'success', 'warning'] as const;
const STEPS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'];

const SURFACES = ['surface', 'zone', 'card'] as const;
const TEXT_COLORS = [
  'ink',
  'muted',
  'brand',
  'brand-strong',
  'gold-strong',
  'danger',
  'success',
  'warning',
  'info',
] as const;

describe('paleta', () => {
  test('RNF-UI-002 · solo trae los colores de la marca: sin la paleta por defecto de Tailwind', () => {
    expect(css).toMatch(/--color-\*:\s*initial;/);
    expect(variables.has('color-blue-500')).toBe(false);
  });

  test.each(TEXT_COLORS.flatMap((text) => SURFACES.map((surface) => [text, surface])))(
    'RNF-UI-002 · texto %s sobre %s llega a 4,5:1',
    (text, surface) => {
      expect(contrastRatio(color(text), color(surface))).toBeGreaterThanOrEqual(TEXT);
    },
  );

  test.each(['brand', 'brand-strong'])(
    'RNF-UI-002 · texto blanco sobre %s llega a 4,5:1',
    (background) => {
      expect(contrastRatio('#FFFFFF', color(background))).toBeGreaterThanOrEqual(TEXT);
    },
  );

  test.each(['gold', 'selected'])('RNF-UI-002 · tinta sobre %s llega a 4,5:1', (background) => {
    expect(contrastRatio(color('ink'), color(background))).toBeGreaterThanOrEqual(TEXT);
  });

  test.each(
    SURFACES.flatMap((surface) => [
      ['line', surface],
      ['selected-line', surface],
    ]),
  )('RNF-UI-002 · borde %s sobre %s llega a 3:1', (border, surface) => {
    expect(contrastRatio(color(border), color(surface))).toBeGreaterThanOrEqual(GRAPHIC);
  });

  test.each([
    ['danger', 'danger', 'danger-soft'],
    ['success', 'success', 'success-soft'],
    ['warning', 'warning-icon', 'warning-soft'],
    ['info', 'info-icon', 'info-soft'],
  ])(
    'RNF-UI-002 · aviso de %s: título a 4,5:1 e ícono a 3:1 sobre su fondo',
    (state, icon, soft) => {
      expect(contrastRatio(color(state), color(soft))).toBeGreaterThanOrEqual(TEXT);
      expect(contrastRatio(color('ink'), color(soft))).toBeGreaterThanOrEqual(TEXT);
      expect(contrastRatio(color(icon), color(soft))).toBeGreaterThanOrEqual(GRAPHIC);
    },
  );

  test.each(['surface', 'zone', ...STEPS.flatMap((step) => [`brand-${step}`, `gold-${step}`])])(
    'RNF-UI-002 · armonía análoga: %s vive entre 50° y 80° del círculo cromático',
    (name) => {
      expect(oklch(name).hue).toBeGreaterThanOrEqual(50);
      expect(oklch(name).hue).toBeLessThanOrEqual(80);
    },
  );

  test.each(STEPS)('RNF-UI-002 · el tono %s tiene la misma luz en todas las familias', (step) => {
    expect(new Set(SCALES.map((scale) => oklch(`${scale}-${step}`).lightness)).size).toBe(1);
  });

  test.each([
    'ink',
    'muted',
    'info',
    'gold-strong',
    'danger',
    'success',
    'warning',
    'brand-strong',
  ])('RNF-UI-002 · el café que se toca no se confunde con %s', (name) => {
    expect(distance('brand', name)).toBeGreaterThanOrEqual(8);
  });
});
