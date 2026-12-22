import 'i18next';
import type { es } from './es.ts';

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: typeof es };
    interpolationPrefix: '{';
    interpolationSuffix: '}';
  }
}
