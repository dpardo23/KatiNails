import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';

const local = {
  SUPABASE_URL: 'http://kong:8000',
  DATABASE_URL: 'postgresql://api_login:clave@db:5432/postgres',
  SUPABASE_SERVICE_ROLE_KEY: 'llave anterior',
  TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5173, https://localhost',
};
const remote = {
  ...local,
  SUPABASE_URL: 'https://proyecto.supabase.co',
  TURNSTILE_SECRET_KEY: '0x4real',
};

describe('HU-CUE-001 · configuración', () => {
  it('HU-CUE-001 · acepta la local, con la llave de prueba de Cloudflare', () => {
    expect(loadConfig(local)).toEqual({
      databaseUrl: local.DATABASE_URL,
      supabaseUrl: local.SUPABASE_URL,
      supabaseSecretKey: 'llave anterior',
      turnstileSecretKey: local.TURNSTILE_SECRET_KEY,
      allowedOrigins: ['http://127.0.0.1:5173', 'https://localhost'],
      sentryDsn: undefined,
      isLocal: true,
    });
  });

  it('HU-CUE-001 · fuera de local, prefiere la llave secreta nueva', () => {
    const keys = JSON.stringify({ default: 'llave nueva' });
    const config = loadConfig({ ...remote, SUPABASE_SECRET_KEYS: keys });
    expect(config).toMatchObject({ isLocal: false, supabaseSecretKey: 'llave nueva' });
  });

  it.each(['1x', '2x', '3x'])('HU-CUE-001 · fuera de local, no arranca con %s000…', (prefix) => {
    const env = { ...remote, TURNSTILE_SECRET_KEY: `${prefix}0000000000000000000000000000000AA` };
    expect(() => loadConfig(env)).toThrow('TURNSTILE_SECRET_KEY');
  });

  it.each([
    ...Object.keys(local).map((name) => [name, '']),
    ['SUPABASE_URL', 'secreto'],
    ['DATABASE_URL', 'https://secreto'],
    ['ALLOWED_ORIGINS', '*'],
    ['ALLOWED_ORIGINS', 'https://secreto.com/ruta'],
    ['SUPABASE_SECRET_KEYS', '{"secreto'],
    ['SUPABASE_SECRET_KEYS', '{"otra":"secreto"}'],
    ['SENTRY_DSN', 'secreto'],
  ])('HU-CUE-001 · %s con "%s" impide arrancar, sin citar el valor', (name = '', value = '') => {
    const load = () => loadConfig({ ...local, [name]: value });
    expect(load).toThrow(name);
    expect(load).not.toThrow('secreto');
  });
});
