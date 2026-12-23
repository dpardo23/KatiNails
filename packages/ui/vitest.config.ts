import { vitestConfig } from '@katinails/config/vitest';
import { mergeConfig } from 'vitest/config';

// La prueba de la paleta lee el tema de Tailwind como texto (?raw): Vitest no debe vaciarlo.
export default mergeConfig(vitestConfig({ threshold: 70 }), {
  test: { css: { include: [/tailwind\.css/] } },
});
