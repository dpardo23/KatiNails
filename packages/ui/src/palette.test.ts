// Cada color por función cumple su contraste mínimo (WCAG 2.2).
import css from '@katinails/config/tailwind.css?raw';
import { describe, expect, test } from 'vitest';
import { contrastRatio, readVariables, resolveVariable } from './contrast.ts';

const variables = readVariables(css);
const color = (name: string) => resolveVariable(variables, `color-${name}`);

/** Texto: 4,5:1. Bordes de campos, íconos y lo elegido: 3:1 (WCAG 2.2, 1.4.3 y 1.4.11). */
const TEXT = 4.5;
const GRAPHIC = 3;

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
});
