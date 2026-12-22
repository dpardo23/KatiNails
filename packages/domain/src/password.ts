import { canonicalEmail } from './email.ts';
import { isValidPhone, nationalNumber } from './phone.ts';
import { countCharacters } from './text.ts';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 64;
/** bcrypt solo usa los primeros 72 bytes. */
export const PASSWORD_MAX_BYTES = 72;

export type PasswordProblem = 'too_short' | 'too_long' | 'personal';
export type PasswordStrength = 'weak' | 'fair' | 'strong';

interface PasswordOwner {
  /** Nombres y apellidos. */
  names: readonly string[];
  email: string;
  /** Celular en formato E.164. */
  phone: string;
}

const SALON_NAME = 'katinails';
/** Una palabra más corta aparece por casualidad en cualquier frase. */
const PERSONAL_WORD_MIN_LENGTH = 3;

/** Bytes en UTF-8. Se calculan a mano porque el dominio no usa APIs del entorno. */
function utf8Bytes(value: string): number {
  return Array.from(value).reduce((total, character) => {
    if (character.length > 1) return total + 4;
    if (character > '\u07ff') return total + 3;
    return total + (character > '\u007f' ? 2 : 1);
  }, 0);
}

/** Quita mayúsculas y tildes para comparar. */
function fold(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
}

/** Lo que va antes de la arroba; todo el texto si no la tiene. */
function localPart(address: string): string {
  // Con límite 1 queda solo el primer trozo, aunque no haya arroba.
  return address.split('@', 1).join('');
}

function personalWords({ names, email, phone }: PasswordOwner): string[] {
  const address = canonicalEmail(email);
  const words = [...names.flatMap((name) => name.split(/\s+/)), address, localPart(address)]
    .map(fold)
    .filter((word) => countCharacters(word) >= PERSONAL_WORD_MIN_LENGTH);
  // El número nacional es parte del E.164: basta con buscarlo. A medio escribir no se compara.
  return isValidPhone(phone) ? [...words, nationalNumber(phone)] : words;
}

/** Reglas que la contraseña incumple. Vacío si es válida. */
export function checkPassword(password: string, person: PasswordOwner): PasswordProblem[] {
  const problems: PasswordProblem[] = [];
  const length = countCharacters(password);
  if (length < PASSWORD_MIN_LENGTH) problems.push('too_short');
  if (length > PASSWORD_MAX_LENGTH || utf8Bytes(password) > PASSWORD_MAX_BYTES) {
    problems.push('too_long');
  }

  const folded = fold(password);
  if ([SALON_NAME, ...personalWords(person)].some((word) => folded.includes(word))) {
    problems.push('personal');
  }
  return problems;
}

/** Fortaleza por largo y variedad. Es un consejo: nunca rechaza una contraseña. */
export function passwordStrength(password: string): PasswordStrength {
  const length = countCharacters(password);
  const distinct = new Set(password).size;
  const kinds = [/\p{Ll}/u, /\p{Lu}/u, /\p{N}/u, /[^\p{L}\p{N}]/u].filter((kind) =>
    kind.test(password),
  ).length;

  if (length < PASSWORD_MIN_LENGTH || distinct < 5 || (length < 12 && kinds === 1)) return 'weak';
  const isLongPhrase = length >= 16;
  const isVaried = length >= 12 && kinds >= 3;
  return distinct >= 8 && (isLongPhrase || isVaried) ? 'strong' : 'fair';
}
