import { describe, expect, it } from 'vitest';
import { en } from './en.ts';
import { es } from './es.ts';
import { pt } from './pt.ts';

interface Texts {
  readonly [key: string]: string | Texts;
}

const PLURAL = /_(zero|one|two|few|many|other)$/;

function flatten(tree: Texts, path = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[path + key, value]] : flatten(value, `${path}${key}.`),
  );
}

/** Claves que le faltan a un idioma. Un texto vacío cuenta como si faltara. */
function missingKeys(reference: Texts, texts: Texts): string[] {
  const written = new Set(
    flatten(texts).flatMap(([key, text]) => (text.trim() === '' ? [] : [key])),
  );
  const needed = flatten(reference).flatMap(([key]) => {
    // Cada idioma tiene sus propios plurales; en los tres, al menos uno y varios.
    const base = key.replace(PLURAL, '');
    return base === key ? [key] : [`${base}_one`, `${base}_other`];
  });
  return [...new Set(needed)].filter((key) => !written.has(key));
}

describe('HU-GEN-007 · Ninguna clave sin traducir', () => {
  it.each([
    ['es', 'en', es, en],
    ['es', 'pt', es, pt],
    ['en', 'es', en, es],
    ['pt', 'es', pt, es],
    ['es', 'es', es, es],
  ])('HU-GEN-007 · lo que está en %s existe en %s', (_from, _to, reference, texts) => {
    expect(missingKeys(reference, texts)).toEqual([]);
  });

  it('HU-GEN-007 · una clave que falta en un idioma falla la prueba', () => {
    const reference = { a: { b: 'x', c: 'x', d: 'x' }, n_one: 'x', n_other: 'x' };
    const texts = { a: { b: 'y', c: ' ' }, n_other: 'y', n_many: 'y' };
    expect(missingKeys(reference, texts)).toEqual(['a.c', 'a.d', 'n_one']);
  });
});
