// cspell:ignore googleusercontent
interface BaseConfig {
  databaseUrl: string;
  supabaseUrl: string;
  supabaseSecretKey: string;
  sentryDsn: string | undefined;
  isLocal: boolean;
}

export interface Config extends BaseConfig {
  /** Emisor (`iss`) que deben traer las sesiones. */
  jwtIssuer: string;
  turnstileSecretKey: string;
  /** Identificador de Katinails en Google: la audiencia (`aud`) de sus tokens. */
  googleClientId: string;
  /** Llaves públicas con las que Google firma. */
  googleCertsUrl: string;
  allowedOrigins: string[];
}

export interface DispatchConfig extends BaseConfig {
  /** Solo falta en local: allí los correos van al buzón de prueba. */
  resend: { apiKey: string; from: string } | undefined;
}

type Environment = Readonly<Record<string, string | undefined>>;

// "kong" es la puerta de Supabase local, vista desde el contenedor de las funciones.
const LOCAL_HOSTS = ['127.0.0.1', 'localhost', 'kong'];
// La base de Supabase local, vista desde el mismo contenedor.
const LOCAL_DATABASE_HOST = 'db';
const TURNSTILE_TEST_KEY = /^[123]x0+/;
const GOOGLE_TEST_CLIENT_ID = 'katinails-local.apps.googleusercontent.com';
const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

// Los errores nombran la variable, nunca su valor.
class ConfigError extends Error {
  override readonly name = 'ConfigError';

  constructor(variable: string, reason: string) {
    super(`${variable}: ${reason}`);
  }
}

/** Un valor vacío cuenta como ausente. */
function optional(env: Environment, name: string): string | undefined {
  const value = env[name]?.trim();
  return value === '' ? undefined : value;
}

function required(env: Environment, name: string): string {
  const value = optional(env, name);
  if (!value) throw new ConfigError(name, 'falta');
  return value;
}

function parseUrl(name: string, value: string, protocols: string[]): URL {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (!url || !protocols.includes(url.protocol))
    throw new ConfigError(name, 'no es una URL válida');
  return url;
}

function parseOrigins(value: string): string[] {
  const origins = value.split(',').map((origin) => origin.trim());
  for (const origin of origins) {
    const url = parseUrl('ALLOWED_ORIGINS', origin, ['https:', 'http:']);
    if (url.origin !== origin) throw new ConfigError('ALLOWED_ORIGINS', 'solo admite orígenes');
  }
  return origins;
}

/** Las llaves nuevas llegan como un objeto JSON por nombre; la anterior, como texto. */
function secretKey(env: Environment): string {
  const keys = optional(env, 'SUPABASE_SECRET_KEYS');
  if (!keys) return required(env, 'SUPABASE_SERVICE_ROLE_KEY');
  try {
    const key = (JSON.parse(keys) as Record<string, unknown>)['default'];
    if (typeof key === 'string' && key !== '') return key;
  } catch {
    // El error de JSON.parse cita el texto: se reemplaza por el de abajo.
  }
  throw new ConfigError('SUPABASE_SECRET_KEYS', 'no trae la llave "default"');
}

/**
 * Una dirección que solo cambia en local. Fuera de local se ignora: `supabase secrets set` también
 * sube los valores de config.toml.
 */
function localUrl(env: Environment, name: string, isLocal: boolean): string | undefined {
  const value = isLocal ? optional(env, name) : undefined;
  if (value) parseUrl(name, value, ['https:', 'http:']);
  return value;
}

/** Lo común a las dos funciones. Cada una se conecta a la base con su propio rol. */
function loadBase(env: Environment, databaseVariable: string): BaseConfig {
  const supabaseUrl = required(env, 'SUPABASE_URL');
  const { hostname, origin } = parseUrl('SUPABASE_URL', supabaseUrl, ['https:', 'http:']);

  const isLocal = LOCAL_HOSTS.includes(hostname);

  const databaseUrl = required(env, databaseVariable);
  const database = parseUrl(databaseVariable, databaseUrl, ['postgresql:', 'postgres:']);
  // `supabase secrets set` también sube los valores de config.toml.
  if (!isLocal && database.hostname === LOCAL_DATABASE_HOST) {
    throw new ConfigError(databaseVariable, 'es la base local');
  }

  const sentryDsn = optional(env, 'SENTRY_DSN');
  if (sentryDsn) parseUrl('SENTRY_DSN', sentryDsn, ['https:']);

  return {
    databaseUrl,
    supabaseUrl: origin,
    supabaseSecretKey: secretKey(env),
    sentryDsn,
    isLocal,
  };
}

/** Lee y comprueba la configuración. Con un valor malo, la API no arranca. */
export function loadConfig(env: Environment): Config {
  const base = loadBase(env, 'DATABASE_URL');

  const turnstileSecretKey = required(env, 'TURNSTILE_SECRET_KEY');
  if (!base.isLocal && TURNSTILE_TEST_KEY.test(turnstileSecretKey)) {
    throw new ConfigError('TURNSTILE_SECRET_KEY', 'es una llave de prueba');
  }

  const googleClientId = required(env, 'GOOGLE_CLIENT_ID');
  if (!base.isLocal && googleClientId === GOOGLE_TEST_CLIENT_ID) {
    throw new ConfigError('GOOGLE_CLIENT_ID', 'es el identificador de prueba');
  }

  return {
    ...base,
    // En local, los tokens llevan la dirección pública y no la de "kong".
    jwtIssuer: localUrl(env, 'JWT_ISSUER', base.isLocal) ?? `${base.supabaseUrl}/auth/v1`,
    turnstileSecretKey,
    googleClientId,
    googleCertsUrl: localUrl(env, 'GOOGLE_CERTS_URL', base.isLocal) ?? GOOGLE_CERTS_URL,
    allowedOrigins: parseOrigins(required(env, 'ALLOWED_ORIGINS')),
  };
}

/**
 * La configuración de `outbox-dispatch`. Las funciones comparten sus secretos: por eso su base no
 * se llama `DATABASE_URL`.
 */
export function loadDispatchConfig(env: Environment): DispatchConfig {
  const base = loadBase(env, 'OUTBOX_DATABASE_URL');
  const resend = base.isLocal
    ? undefined
    : { apiKey: required(env, 'RESEND_API_KEY'), from: required(env, 'EMAIL_FROM') };
  return { ...base, resend };
}
