import { countCharacters } from './text.ts';

export const FIRST_NAMES_MAX_LENGTH = 50;
export const LAST_NAMES_MAX_LENGTH = 80;

export type NameProblem = 'required' | 'digits' | 'symbols' | 'separators' | 'too_long';

/**
 * Nombre tal como se guarda: sin espacios sobrantes ni caracteres que no se ven, con las tildes
 * compuestas (NFC) y con el apóstrofo recto. Los teléfonos escriben el curvo por su cuenta.
 */
export function normalizeName(value: string): string {
  return value
    .replace(/\p{Default_Ignorable_Code_Point}/gu, '')
    .trim()
    .replace(/\s+/g, ' ')
    .replaceAll('\u2019', "'")
    .normalize('NFC');
}

const distinct = (value: string, pattern: RegExp) => [...new Set(value.match(pattern))];

/** Caracteres que un nombre no admite, sin repetir y en el orden en que aparecen. */
export function forbiddenNameCharacters(value: string): { digits: string[]; symbols: string[] } {
  const name = normalizeName(value);
  return {
    digits: distinct(name, /\p{N}/gu),
    symbols: distinct(name, /[^\p{L}\p{N} '-]/gu),
  };
}

/** Primer problema de unos nombres o apellidos, o `null` si son válidos. */
export function findNameProblem(value: string, maxLength: number): NameProblem | null {
  const name = normalizeName(value);
  if (name === '') return 'required';
  const { digits, symbols } = forbiddenNameCharacters(name);
  if (digits.length > 0) return 'digits';
  if (symbols.length > 0) return 'symbols';
  // El guion y el apóstrofo van entre letras: "Ana-María", "D'Angelo".
  if (!/^\p{L}+(?:[ '-]\p{L}+)*$/u.test(name)) return 'separators';
  return countCharacters(name) > maxLength ? 'too_long' : null;
}
