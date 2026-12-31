import type { z } from 'zod/mini';

/** Un cuerpo válido, o los campos con error. */
export type Parsed<T> =
  { ok: true; data: T } | { ok: false; code: 'validation_failed'; fields: string[] };

function fieldNames(issue: z.core.$ZodIssue): string[] {
  const [name] = issue.path;
  if (name !== undefined) return [String(name)];
  return issue.code === 'unrecognized_keys' ? issue.keys : [];
}

/** Valida un cuerpo y nombra una sola vez cada campo con error. */
export function parseWith<T>(schema: z.ZodMiniType<T>, input: unknown): Parsed<T> {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const fields = [...new Set(result.error.issues.flatMap(fieldNames))];
  return { ok: false, code: 'validation_failed', fields };
}
