import { describe, expect, test } from 'vitest';
import { copyProblems, sourceProblems } from './text-rules.ts';

describe('copyProblems', () => {
  test('RNF-UI-002 · un texto limpio no tiene problemas', () => {
    expect(copyProblems('Sáb 9 ene, 11:00, con Andrea. Bs 120,00 {requestId} <login>…')).toEqual(
      [],
    );
  });

  test.each([
    ['Listo 💅', 'emoji'],
    ['Crear cuenta · Katinails', 'punto medio'],
    ['10:00 – 11:00', 'guion largo'],
    ['Katinails — salón', 'guion largo'],
    ['−Bs 20', 'guion largo'],
    ['E-mail', 'guion'],
    ['nombre_de_usuaria', 'guion bajo'],
  ])('RNF-UI-002 · "%s" tiene %s', (text, problem) => {
    expect(copyProblems(text)).toEqual([problem]);
  });
});

describe('sourceProblems', () => {
  test('RNF-UI-002 · el código puede usar guiones, tachado y quitar el subrayado', () => {
    expect(
      sourceProblems('className="no-underline line-through text-brand-700 min-h-11 snake_case"'),
    ).toEqual([]);
  });

  test.each([
    ['className="underline decoration-2"'],
    ['text-decoration: underline;'],
    ['text-decoration-line: overline;'],
    ['className="overline"'],
  ])('RNF-UI-002 · "%s" subraya o pone una línea encima', (source) => {
    expect(sourceProblems(source)).toEqual(['subrayado o línea encima']);
  });

  test('RNF-UI-002 · los símbolos prohibidos tampoco van en el código', () => {
    expect(sourceProblems('document.title = `${title} · Katinails`; // ✨')).toEqual([
      'emoji',
      'punto medio',
    ]);
  });
});
