import { registrationSchema } from '@katinails/contracts';
import { canonicalEmail, forbiddenNameCharacters } from '@katinails/domain';
import type { FieldErrors, Resolver } from 'react-hook-form';
import { isPasswordProblem, passwordIssue } from '../../lib/password-issue.ts';
import { FIELD_NAMES, type FieldName, isFieldName, toRegistration } from './form-values.ts';
import type { RegisterFormValues } from './form-values.ts';
import { type FieldIssue, type FieldProblem, isFieldProblem } from './messages.ts';

/** Lo que ya respondieron la API y Have I Been Pwned sobre lo escrito. */
export interface KnownAnswers {
  takenEmail?: string;
  /** Lo que la API rechazó sin decir por qué. Sigue marcado hasta que la persona lo cambia. */
  rejected?: Partial<Record<FieldName, unknown>>;
  isBreached: (password: string) => boolean;
}

export type FieldIssues = Partial<Record<FieldName, FieldIssue>>;

/** Con más de estos caracteres distintos, el mensaje deja de ayudar. */
const MAX_CHARACTERS_SHOWN = 5;
/** Separa las partes de un problema dentro del error del formulario. */
const SEPARATOR = ' ';

/** Los caracteres que sobran en un nombre. */
export function detailsOf(problem: FieldProblem, value: string): readonly string[] {
  switch (problem) {
    case 'name_digits':
      return forbiddenNameCharacters(value).digits.slice(0, MAX_CHARACTERS_SHOWN);
    case 'name_symbols':
      return forbiddenNameCharacters(value).symbols.slice(0, MAX_CHARACTERS_SHOWN);
    default:
      return [];
  }
}

function schemaIssues(values: RegisterFormValues): FieldIssues {
  const issues: FieldIssues = {};
  // El idioma y la ficha de Turnstile no los escribe la persona: aquí solo completan el esquema.
  const extra = { locale: 'es', turnstileToken: 'pending' } as const;
  const { error } = registrationSchema.safeParse(toRegistration(values, extra));
  for (const { path, message } of error?.issues ?? []) {
    const field = String(path[0]);
    if (!isFieldName(field) || issues[field]) continue;
    const value = String(values[field]);
    // Un correo vacío pide el dato en vez de hablar de su formato.
    const found = field === 'email' && value.trim() === '' ? 'email_required' : message;
    const problem = isFieldProblem(found) ? found : 'field_rejected';
    issues[field] = isPasswordProblem(problem)
      ? passwordIssue(problem, value)
      : { problem, details: detailsOf(problem, value) };
  }
  return issues;
}

/** Problemas de cada campo: primero las reglas compartidas, después las respuestas conocidas. */
export function findIssues(
  values: RegisterFormValues,
  known: KnownAnswers = { isBreached: () => false },
): FieldIssues {
  const issues = schemaIssues(values);
  if (known.takenEmail === canonicalEmail(values.email)) {
    issues.email ??= { problem: 'email_taken', details: [] };
  }
  for (const name of FIELD_NAMES) {
    if (known.rejected && name in known.rejected && known.rejected[name] === values[name]) {
      issues[name] ??= { problem: 'field_rejected', details: [] };
    }
  }
  if (known.isBreached(values.password)) {
    issues.password ??= { problem: 'password_breached', details: [] };
  }
  return issues;
}

/**
 * Así viaja un problema por el formulario: el código en `type` y sus partes en `message`. Si cambia
 * una parte, el formulario ve otro error y el texto se actualiza.
 */
export const toFieldError = ({
  problem,
  details,
}: {
  problem: string;
  details: readonly string[];
}) => ({
  type: problem,
  message: details.join(SEPARATOR),
});

/** Problemas que guarda el formulario, para mostrarlos. */
export function issuesIn(errors: FieldErrors<RegisterFormValues>): FieldIssues {
  const issues: FieldIssues = {};
  for (const name of FIELD_NAMES) {
    const { type, message } = errors[name] ?? {};
    if (!isFieldProblem(type)) continue;
    issues[name] = { problem: type, details: message ? message.split(SEPARATOR) : [] };
  }
  return issues;
}

export function createResolver(known: KnownAnswers): Resolver<RegisterFormValues> {
  return (values) => {
    const errors = Object.fromEntries(
      Object.entries(findIssues(values, known)).map(([name, issue]) => [name, toFieldError(issue)]),
    );
    return Object.keys(errors).length === 0 ? { values, errors: {} } : { values: {}, errors };
  };
}
