// Lo que nunca aparece en la interfaz en producción: emojis, guiones,
// puntos medios y líneas debajo o encima del texto. El tachado sí se permite.

interface Rule {
  readonly name: string;
  readonly pattern: RegExp;
}

const EMOJI: Rule = { name: 'emoji', pattern: /\p{Extended_Pictographic}/u };
const MIDDLE_DOT: Rule = { name: 'punto medio', pattern: /·/ };
const LONG_DASH: Rule = { name: 'guion largo', pattern: /[\u2010-\u2015\u2212]/ };
const HYPHEN: Rule = { name: 'guion', pattern: /-/ };
const UNDERSCORE: Rule = { name: 'guion bajo', pattern: /_/ };
// `underline` y `overline` sueltos: clases de Tailwind o valores de `text-decoration`.
// `no-underline` y `line-through` no cuentan.
const TEXT_LINE: Rule = {
  name: 'subrayado o línea encima',
  pattern: /(?<![\w-])(underline|overline)(?![\w-])/,
};

function check(text: string, rules: readonly Rule[]): string[] {
  return rules.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);
}

/** Problemas de un texto que ve la clienta o el personal. */
export function copyProblems(text: string): string[] {
  return check(text, [EMOJI, MIDDLE_DOT, LONG_DASH, HYPHEN, UNDERSCORE]);
}

/** Problemas de un archivo de código o de estilos que arma la interfaz. */
export function sourceProblems(source: string): string[] {
  return check(source, [EMOJI, MIDDLE_DOT, LONG_DASH, TEXT_LINE]);
}
