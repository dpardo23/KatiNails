import { countCharacters } from './text.ts';

const NAME_MAX_LENGTH = 50;

/** Nombre tal como se guarda: sin espacios sobrantes y con las tildes compuestas (NFC). */
export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').normalize('NFC');
}

/** Solo letras de cualquier alfabeto y espacios, de 1 a 50 caracteres. */
export function isValidName(value: string): boolean {
  const name = normalizeName(value);
  return /^[\p{L} ]+$/u.test(name) && countCharacters(name) <= NAME_MAX_LENGTH;
}

/** Basta con uno de los dos apellidos. */
export function hasLastName(paternal: string, maternal: string): boolean {
  return normalizeName(paternal) !== '' || normalizeName(maternal) !== '';
}
