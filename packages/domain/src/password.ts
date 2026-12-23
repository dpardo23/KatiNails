import { canonicalEmail } from './email.ts';
import { isValidPhone, nationalNumber } from './phone.ts';
import { countCharacters } from './text.ts';

const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 64;
/** bcrypt solo usa los primeros 72 bytes. */
const PASSWORD_MAX_BYTES = 72;

/** Desde este largo es una frase: no necesita mezclar tipos de caracteres (ADR-0070). */
const PASSWORD_PHRASE_LENGTH = 16;

export type PasswordProblem = 'incomplete' | 'too_long' | 'repeated' | 'sequence' | 'personal';

interface PasswordOwner {
  /** Nombres y apellidos. */
  names: readonly string[];
  email: string;
  /** Celular en formato E.164, si ya lo dio. */
  phone?: string;
}

const SALON_NAME = 'katinails';
/** Una palabra más corta aparece por casualidad en cualquier frase. */
const PERSONAL_WORD_MIN_LENGTH = 3;
/** Partes de un apellido que también son palabras comunes: "De los Ríos", "Del Carmen", "dos Santos". */
const PARTICLES = new Set(['del', 'las', 'los', 'das', 'dos']);

const RULES = {
  length: (password: string) => countCharacters(password) >= PASSWORD_MIN_LENGTH,
  lowercase: (password: string) => /\p{Ll}/u.test(password),
  uppercase: (password: string) => /\p{Lu}/u.test(password),
  digit: (password: string) => /\p{Nd}/u.test(password),
  // Todo lo que no es letra, número ni espacio. La tilde separada de su letra no cuenta.
  symbol: (password: string) => /[^\p{L}\p{M}\p{N}\s]/u.test(password),
};
export type PasswordRule = keyof typeof RULES;
/** Las cinco reglas, en el orden en que se le piden a la persona. */
export const PASSWORD_RULES = Object.keys(RULES) as PasswordRule[];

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

function personalWords({ names, email, phone = '' }: PasswordOwner): string[] {
  const address = canonicalEmail(email);
  const words = [
    // El nombre compuesto entero y sus partes: "Li-An" son dos partes demasiado cortas.
    ...names.flatMap((name) => [...name.split(/\s+/), ...name.split(/[\s'\u2019-]+/)]),
    address,
    localPart(address),
  ]
    .map(fold)
    .filter((word) => countCharacters(word) >= PERSONAL_WORD_MIN_LENGTH && !PARTICLES.has(word));
  // El número nacional es parte del E.164: basta con buscarlo. A medio escribir no se compara.
  return isValidPhone(phone) ? [...words, nationalNumber(phone)] : words;
}

/** Cuatro letras sin tilde o cuatro números seguidos, hacia arriba o hacia abajo: "1234", "9876". */
function hasSequence(password: string): boolean {
  const runs = password.toLowerCase().match(/[a-z]{4,}|[0-9]{4,}/g) ?? [];
  return runs.some((run) => {
    const steps = Array.from(run, (_, index) => run.charCodeAt(index + 1) - run.charCodeAt(index));
    return [1, -1].some((step) =>
      steps.some((_, index) => [0, 1, 2].every((offset) => steps[index + offset] === step)),
    );
  });
}

/** Reglas que faltan. Ninguna si es una frase larga. */
export function missingPasswordRules(password: string): PasswordRule[] {
  if (countCharacters(password) >= PASSWORD_PHRASE_LENGTH) return [];
  return PASSWORD_RULES.filter((rule) => !RULES[rule](password));
}

/** Cuántos caracteres hay que quitar del final para que quepa. */
export function passwordExcess(password: string): number {
  const characters = Array.from(password);
  let kept = Math.min(characters.length, PASSWORD_MAX_LENGTH);
  while (utf8Bytes(characters.slice(0, kept).join('')) > PASSWORD_MAX_BYTES) kept -= 1;
  return characters.length - kept;
}

/** Reglas que la contraseña incumple, de la más básica a la más fina. Vacío si es válida. */
export function checkPassword(password: string, person: PasswordOwner): PasswordProblem[] {
  const problems: PasswordProblem[] = [];
  if (missingPasswordRules(password).length > 0) problems.push('incomplete');
  if (passwordExcess(password) > 0) problems.push('too_long');
  if (/(.)\1{3}/su.test(password.toLowerCase())) problems.push('repeated');
  if (hasSequence(password)) problems.push('sequence');

  const folded = fold(password);
  if ([SALON_NAME, ...personalWords(person)].some((word) => folded.includes(word))) {
    problems.push('personal');
  }
  return problems;
}
