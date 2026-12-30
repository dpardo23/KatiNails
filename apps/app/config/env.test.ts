// cspell:ignore googleusercontent
import { describe, expect, it } from 'vitest';
import { findShadowedEnv, parseAppEnv } from './env.ts';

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

describe('HU-CUE-001 · variables obligatorias', () => {
  const env = {
    VITE_SUPABASE_URL: 'https://abc.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_xxxxxxxxxxxxxxxxxxxx',
    VITE_API_URL: 'https://abc.supabase.co/functions/v1/api',
  };

  it('no compila sin la llave pública de Turnstile', () => {
    expect(() => parseAppEnv(env)).toThrow(/VITE_TURNSTILE_SITE_KEY/);
    expect(() => parseAppEnv({ ...env, VITE_TURNSTILE_SITE_KEY: '' })).toThrow(
      /VITE_TURNSTILE_SITE_KEY/,
    );
  });

  const complete = {
    ...env,
    VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    VITE_GOOGLE_CLIENT_ID: 'prueba.apps.googleusercontent.com',
  };

  it('HU-CUE-005 · no compila sin el cliente de Google', () => {
    expect(() => parseAppEnv({ ...complete, VITE_GOOGLE_CLIENT_ID: '' })).toThrow(
      /VITE_GOOGLE_CLIENT_ID/,
    );
  });

  it('acepta la llave pública de Supabase', () => {
    expect(parseAppEnv(complete).VITE_SUPABASE_PUBLISHABLE_KEY).toBe(
      env.VITE_SUPABASE_PUBLISHABLE_KEY,
    );
  });

  /** Llave antigua con forma de JWT, armada aquí para no dejarla escrita en el código. */
  const encodeSegment = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const legacyServiceKey = [
    encodeSegment({ alg: 'HS256', typ: 'JWT' }),
    encodeSegment({ role: 'service_role' }),
    'firma',
  ].join('.');

  it.each([
    'sb_secret_xxxxxxxxxxxxxxxxxxxxxxxx',
    legacyServiceKey,
    'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
  ])('no compila con una llave que no es la pública: %s', (key) => {
    expect(() => parseAppEnv({ ...complete, VITE_SUPABASE_PUBLISHABLE_KEY: key })).toThrow(
      /VITE_SUPABASE_PUBLISHABLE_KEY/,
    );
  });
});
