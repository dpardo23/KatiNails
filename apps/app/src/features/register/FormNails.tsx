import { useFormContext, useWatch } from 'react-hook-form';
import { NailArt } from '../../components/NailArt.tsx';
import type { RegisterFormValues } from './form-values.ts';
import { findIssues, issuesIn } from './resolver.ts';

/** Cinco datos, cinco uñas: cada dato bien puesto pinta la suya. */
const NAIL_FIELDS = ['firstNames', 'lastNames', 'email', 'password', 'ageDeclaration'] as const;

export function FormNails({ className }: { className: string }) {
  const { control, getValues, formState } = useFormContext<RegisterFormValues>();
  useWatch({ control });
  // Lo que ya se ve mal cuenta también: por ejemplo, un correo que ya tiene cuenta.
  const issues = { ...findIssues(getValues()), ...issuesIn(formState.errors) };
  return <NailArt painted={NAIL_FIELDS.map((name) => !issues[name])} className={className} />;
}
