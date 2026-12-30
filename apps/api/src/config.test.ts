// cspell:ignore googleusercontent
import { describe, expect, it } from 'vitest';
import { loadConfig, loadDispatchConfig } from './config.ts';

const local = {
  SUPABASE_URL: 'http://kong:8000',
  DATABASE_URL: 'postgresql://api_login:clave@db:5432/postgres',
  SUPABASE_SERVICE_ROLE_KEY: 'llave anterior',
  TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
  GOOGLE_CLIENT_ID: 'katinails-local.apps.googleusercontent.com',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5173, https://localhost',
};
const remote = {
  ...local,
  SUPABASE_URL: 'https://proyecto.supabase.co',
  DATABASE_URL: 'postgresql://api_login:secreto@pooler.example.com:6543/postgres',
  TURNSTILE_SECRET_KEY: '0x4real',
  GOOGLE_CLIENT_ID: 'real.apps.googleusercontent.com',
};

describe('HU-CUE-001 · configuración', () => {
  it('HU-CUE-001 · acepta la local, con la llave de prueba de Cloudflare', () => {
    expect(loadConfig(local)).toEqual({
      databaseUrl: local.DATABASE_URL,
      supabaseUrl: local.SUPABASE_URL,
      supabaseSecretKey: 'llave anterior',
      jwtIssuer: 'http://kong:8000/auth/v1',
      turnstileSecretKey: local.TURNSTILE_SECRET_KEY,
      googleClientId: local.GOOGLE_CLIENT_ID,
      googleCertsUrl: 'https://www.googleapis.com/oauth2/v3/certs',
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

describe('HU-GEN-001 · emisor de las sesiones', () => {
  const JWT_ISSUER = 'http://127.0.0.1:56321/auth/v1';

  it('HU-GEN-001 · en local, usa JWT_ISSUER', () => {
    expect(loadConfig({ ...local, JWT_ISSUER }).jwtIssuer).toBe(JWT_ISSUER);
  });

  it('HU-GEN-001 · fuera de local, siempre sale de SUPABASE_URL', () => {
    const { jwtIssuer } = loadConfig({ ...remote, JWT_ISSUER });
    expect(jwtIssuer).toBe('https://proyecto.supabase.co/auth/v1');
  });

  it('HU-GEN-001 · un JWT_ISSUER que no es una URL impide arrancar, sin citar el valor', () => {
    const load = () => loadConfig({ ...local, JWT_ISSUER: 'secreto' });
    expect(load).toThrow('JWT_ISSUER');
    expect(load).not.toThrow('secreto');
  });
});

describe('HU-CUE-005 · configuración de Google', () => {
  const GOOGLE_CERTS_URL = 'http://google-issuer/oauth2/v3/certs';

  it('HU-CUE-005 · fuera de local, no arranca con el identificador de prueba', () => {
    const load = () => loadConfig({ ...remote, GOOGLE_CLIENT_ID: local.GOOGLE_CLIENT_ID });
    expect(load).toThrow('GOOGLE_CLIENT_ID');
    expect(load).not.toThrow(local.GOOGLE_CLIENT_ID);
  });

  it('HU-CUE-005 · GOOGLE_CERTS_URL solo vale en local', () => {
    expect(loadConfig({ ...local, GOOGLE_CERTS_URL }).googleCertsUrl).toBe(GOOGLE_CERTS_URL);
    expect(loadConfig({ ...remote, GOOGLE_CERTS_URL })).toMatchObject({
      googleClientId: remote.GOOGLE_CLIENT_ID,
      googleCertsUrl: 'https://www.googleapis.com/oauth2/v3/certs',
    });
  });

  it('HU-CUE-005 · un GOOGLE_CERTS_URL que no es una URL impide arrancar, sin citarlo', () => {
    const load = () => loadConfig({ ...local, GOOGLE_CERTS_URL: 'secreto' });
    expect(load).toThrow('GOOGLE_CERTS_URL');
    expect(load).not.toThrow('secreto');
  });
});

describe('HU-CUE-002 · configuración del envío de correos', () => {
  const OUTBOX_DATABASE_URL = 'postgresql://outbox_dispatcher:clave@db:5432/postgres';
  const { SUPABASE_SERVICE_ROLE_KEY } = local;
  const localDispatch = {
    SUPABASE_URL: local.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    OUTBOX_DATABASE_URL,
  };
  const remoteDispatch = {
    ...localDispatch,
    SUPABASE_URL: remote.SUPABASE_URL,
    OUTBOX_DATABASE_URL: remote.DATABASE_URL,
    RESEND_API_KEY: 'llave de correo',
    EMAIL_FROM: 'Katinails <hola@example.com>',
  };

  it('HU-CUE-002 · en local nunca usa Resend, aunque haya llave', () => {
    const { RESEND_API_KEY, EMAIL_FROM } = remoteDispatch;
    const config = loadDispatchConfig({ ...localDispatch, RESEND_API_KEY, EMAIL_FROM });
    expect(config).toEqual({
      databaseUrl: OUTBOX_DATABASE_URL,
      supabaseUrl: local.SUPABASE_URL,
      supabaseSecretKey: SUPABASE_SERVICE_ROLE_KEY,
      sentryDsn: undefined,
      isLocal: true,
      resend: undefined,
    });
  });

  it('HU-CUE-002 · fuera de local usa Resend', () => {
    expect(loadDispatchConfig(remoteDispatch)).toMatchObject({
      isLocal: false,
      resend: { apiKey: 'llave de correo', from: 'Katinails <hola@example.com>' },
    });
  });

  it.each(Object.keys(remoteDispatch))('HU-CUE-002 · fuera de local, sin %s no arranca', (name) => {
    expect(() => loadDispatchConfig({ ...remoteDispatch, [name]: '' })).toThrow(name);
  });

  it.each([
    ['DATABASE_URL', () => loadConfig({ ...remote, DATABASE_URL: local.DATABASE_URL })],
    ['OUTBOX_DATABASE_URL', () => loadDispatchConfig({ ...remoteDispatch, OUTBOX_DATABASE_URL })],
  ])('HU-CUE-002 · fuera de local, %s no puede ser la base local', (name, load) => {
    expect(load).toThrow(`${name}: es la base local`);
  });

  it('HU-CUE-002 · a la API no le hace falta nada del envío', () => {
    expect(() => loadConfig(remote)).not.toThrow();
  });
});
