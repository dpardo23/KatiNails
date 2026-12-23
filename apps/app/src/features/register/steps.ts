import type { FieldName } from './form-values.ts';
import type { FieldIssues } from './resolver.ts';

/** Una pregunta por pantalla, con los campos que la responden. */
const STEP_FIELDS = {
  name: ['firstNames', 'lastNames'],
  email: ['email'],
  password: ['password'],
  finish: ['ageDeclaration', 'acceptLegal'],
} as const satisfies Record<string, readonly FieldName[]>;

export type Step = keyof typeof STEP_FIELDS;
export const STEPS = ['name', 'email', 'password', 'finish'] as const satisfies readonly Step[];
export const LAST_STEP = 'finish';

export const parseStep = (value: unknown): Step | undefined => STEPS.find((step) => step === value);

/** Primer campo del paso que falta corregir. */
export const problemIn = (step: Step, issues: FieldIssues): FieldName | undefined =>
  STEP_FIELDS[step].find((name) => issues[name]);

/** Primer paso después de `after` al que le falta algo. Sin pendientes, el último. */
export const nextPending = (issues: FieldIssues, after?: Step): Step =>
  STEPS.slice(after ? STEPS.indexOf(after) + 1 : 0).find((step) => problemIn(step, issues)) ??
  LAST_STEP;

export const fieldsOf = (step: Step): readonly FieldName[] => STEP_FIELDS[step];

/** Primera pregunta que tiene alguno de estos campos. */
export const stepOf = (names: readonly FieldName[]): Step | undefined =>
  STEPS.find((step) => fieldsOf(step).some((name) => names.includes(name)));
