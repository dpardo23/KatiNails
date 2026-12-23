// El sitio en producción no lleva emojis, guiones largos, puntos medios ni subrayado.
import { sourceProblems } from '@katinails/ui';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const SRC = join(import.meta.dirname);

test('RNF-UI-002 · ninguna página ni estilo del sitio subraya ni usa símbolos prohibidos', () => {
  const problems = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(astro|mdx?|css|tsx?)$/.test(file) && !file.endsWith('.test.ts'))
    .flatMap((file) =>
      sourceProblems(readFileSync(join(SRC, file), 'utf8')).map((problem) => `${file}: ${problem}`),
    );
  expect(problems).toEqual([]);
});
