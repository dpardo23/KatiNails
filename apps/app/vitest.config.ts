import { vitestConfig } from '@katinails/config/vitest';

// Con E2E (Playwright) se prueba lo que necesita un navegador: la pantalla y sus hooks, y los módulos
// que solo conectan la app con el navegador o con supabase-js. Las decisiones van en módulos propios,
// con pruebas unitarias.
export default vitestConfig({
  threshold: 70,
  include: ['src/**/*.{ts,tsx}', 'config/**/*.ts'],
  exclude: [
    'src/main.tsx',
    'src/**/*.d.ts',
    'src/routes/**',
    'src/components/**',
    'src/features/**/*.tsx',
    'src/features/**/use-*.ts',
    'src/features/register/turnstile-script.ts',
    'src/i18n/index.ts',
    'src/lib/use-*.ts',
    'src/lib/{session,session-key,email-verification,installed-app}.ts',
  ],
});
