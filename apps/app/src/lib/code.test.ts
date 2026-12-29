import { describe, expect, it } from 'vitest';
import { isComplete, toCode } from './code.ts';

describe('HU-CUE-002 · Código escrito o pegado', () => {
  it.each([
    ['482913', '482913'],
    [' 482 913\n', '482913'],
    ['012345', '012345'],
    ['Tu código es 482913. Vence en 10 min', '482913'],
    ['48a2', '482'],
    ['4829137', '482913'],
    ['hola', ''],
  ])('%j queda en %j', (text, code) => {
    expect(toCode(text)).toBe(code);
  });

  it('está completo con 6 dígitos', () => {
    expect(isComplete('48291')).toBe(false);
    expect(isComplete('482913')).toBe(true);
  });
});
