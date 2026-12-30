import { z } from 'zod';

// Variables públicas de la app, validadas al compilar.
// Si falta una o es inválida, el build se detiene.
const httpsOrLocal = z
  .url()
  .refine(
    (value) =>
      value.startsWith('https://') || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(value),
    'debe usar https (o http://127.0.0.1 en local)',
  );

const appEnvSchema = z.object({
  VITE_SUPABASE_URL: httpsOrLocal,
  // Solo la llave pública: la secreta o un JWT dentro del build quedarían a la vista de todos.
  VITE_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .regex(/^sb_publishable_[\w-]{16,}$/, 'debe ser la llave pública (sb_publishable_…)'),
  VITE_API_URL: httpsOrLocal,
  VITE_TURNSTILE_SITE_KEY: z.string().min(1),
  VITE_GOOGLE_CLIENT_ID: z.string().min(1),
  // ⚠ Se vuelven obligatorias cuando entren Sentry y los archivos de R2.
  VITE_SENTRY_DSN: z.url().optional(),
  VITE_R2_PUBLIC_URL: httpsOrLocal.optional(),
});

export type AppEnv = z.infer<typeof appEnvSchema>;

export function parseAppEnv(raw: Record<string, string | undefined>): AppEnv {
  const cleaned = Object.fromEntries(
    Object.entries(raw).filter(([, value]) => value !== undefined && value !== ''),
  );
  const result = appEnvSchema.safeParse(cleaned);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Variables de entorno inválidas para la app:\n${problems}`);
  }
  return result.data;
}

/**
 * Variables `VITE_*` del entorno de la terminal que pisan las de un archivo `.env.<modo>`.
 * Vite da prioridad al entorno, así que un build de staging hecho en la PC (con `.env.local`
 * cargado por mise) saldría con los valores de desarrollo sin avisar (hallazgo R8.5).
 */
export function findShadowedEnv(
  fileVars: Record<string, string | undefined>,
  processEnv: Record<string, string | undefined>,
): string[] {
  return Object.entries(fileVars)
    .filter(([name]) => name.startsWith('VITE_'))
    .filter(([name, value]) => processEnv[name] !== undefined && processEnv[name] !== value)
    .map(([name]) => name)
    .sort();
}
