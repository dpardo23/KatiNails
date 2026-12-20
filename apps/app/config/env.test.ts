import { describe, expect, it } from 'vitest';
import { findShadowedEnv } from './env.ts';

describe('R8.5 · variables del entorno que pisan el archivo del modo', () => {
  const file = {
    VITE_SUPABASE_URL: 'https://abc.supabase.co',
    VITE_API_URL: 'https://abc.supabase.co/functions/v1/api',
    OTRA: 'x',
  };

  it('avisa de cada VITE_* del entorno con otro valor', () => {
    const env = {
      VITE_SUPABASE_URL: 'http://127.0.0.1:56321',
      VITE_API_URL: 'http://127.0.0.1:56321/functions/v1/api',
    };
    expect(findShadowedEnv(file, env)).toEqual(['VITE_API_URL', 'VITE_SUPABASE_URL']);
  });

  it('no avisa si el entorno no la define o tiene el mismo valor', () => {
    expect(findShadowedEnv(file, {})).toEqual([]);
    expect(findShadowedEnv(file, { VITE_SUPABASE_URL: 'https://abc.supabase.co' })).toEqual([]);
  });

  it('ignora las variables que no son VITE_*', () => {
    expect(findShadowedEnv(file, { OTRA: 'y' })).toEqual([]);
  });
});
