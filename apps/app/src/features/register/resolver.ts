import { registrationSchema } from '@katinails/contracts';
import { canonicalEmail } from '@katinails/domain';
import type { Resolver } from 'react-hook-form';
import { FIELD_NAMES, type FieldName, fieldOf, formPhone, toRegistration } from './form-values.ts';
import type { RegisterFormValues } from './form-values.ts';
import { type FieldProblem, isFieldProblem } from './messages.ts';

/** Lo que ya respondieron la API y Have I Been Pwned sobre lo escrito. */
export interface KnownAnswers {
  takenEmail?: string;
  takenPhone?: string;
  isBreached: (password: string) => boolean;
}

export type FieldProblems = Partial<Record<FieldName, FieldProblem>>;

/** Un campo vacío pide el dato en vez de hablar de su formato. */
const PROBLEM_WHEN_BLANK: FieldProblems = {
  firstNames: 'first_names_required',
  phoneNumber: 'phone_required',
  email: 'email_required',
};

function schemaProblems(values: RegisterFormValues): FieldProblems {
  const problems: FieldProblems = {};
  // El idioma y la ficha de Turnstile no los escribe la persona: aquí solo completan el esquema.
  const extra = { locale: 'es', turnstileToken: 'pending' } as const;
  const { error } = registrationSchema.safeParse(toRegistration(values, extra));
  for (const { path, message } of error?.issues ?? []) {
    const field = fieldOf(String(path[0]));
    if (!field || problems[field]) continue;
    const isBlank = String(values[field]).trim() === '';
    const problem = (isBlank ? PROBLEM_WHEN_BLANK[field] : undefined) ?? message;
    problems[field] = isFieldProblem(problem) ? problem : 'field_rejected';
  }
  return problems;
}

/** Problemas de cada campo: primero las reglas compartidas, después las respuestas conocidas. */
export function findProblems(values: RegisterFormValues, known: KnownAnswers): FieldProblems {
  const problems = schemaProblems(values);
  const { password, passwordConfirm } = values;
  if (known.takenEmail === canonicalEmail(values.email)) problems.email ??= 'email_taken';
  if (known.takenPhone === formPhone(values)) problems.phoneNumber ??= 'phone_taken';
  if (known.isBreached(password)) problems.password ??= 'password_breached';
  if (passwordConfirm !== password) problems.passwordConfirm = 'password_mismatch';
  return problems;
}

export function createResolver(known: KnownAnswers): Resolver<RegisterFormValues> {
  return (values) => {
    const problems = findProblems(values, known);
    const errors = Object.fromEntries(
      FIELD_NAMES.filter((name) => problems[name]).map((name) => [
        name,
        { type: 'validate', message: problems[name] },
      ]),
    );
    return Object.keys(errors).length === 0 ? { values, errors: {} } : { values: {}, errors };
  };
}
