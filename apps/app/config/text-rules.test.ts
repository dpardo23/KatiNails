// La interfaz en producción no lleva emojis, guiones, puntos medios ni subrayado.
import { copyProblems, sourceProblems } from '@katinails/ui';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, test } from 'vitest';
import { en } from '../src/i18n/en.ts';
import { es } from '../src/i18n/es.ts';
import { pt } from '../src/i18n/pt.ts';

const APP = join(import.meta.dirname, '..');

interface Texts {
  readonly [key: string]: string | Texts;
}

function texts(tree: Texts, path: string): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[`${path}.${key}`, value]] : texts(value, `${path}.${key}`),
  );
}

/** Archivos que arman la interfaz, sin pruebas ni código generado. */
function interfaceFiles(): string[] {
  const files = readdirSync(join(APP, 'src'), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(tsx?|css)$/.test(file))
    .filter((file) => !/\.test\.tsx?$|\.gen\.ts$|\.d\.ts$/.test(file))
    .map((file) => join(APP, 'src', file));
  return [...files, join(APP, 'index.html')];
}

describe('RNF-UI-002 · textos de la app', () => {
  test('RNF-UI-002 · ningún texto en español, inglés o portugués trae emoji, guion ni punto medio', () => {
    const problems = [...texts(es, 'es'), ...texts(en, 'en'), ...texts(pt, 'pt')].flatMap(
      ([key, text]) => copyProblems(text).map((problem) => `${key}: ${problem}`),
    );
    expect(problems).toEqual([]);
  });

  test('RNF-UI-002 · ningún archivo de la interfaz subraya ni usa símbolos prohibidos', () => {
    const problems = interfaceFiles().flatMap((file) =>
      sourceProblems(readFileSync(file, 'utf8')).map(
        (problem) => `${relative(APP, file)}: ${problem}`,
      ),
    );
    expect(problems).toEqual([]);
  });
});
