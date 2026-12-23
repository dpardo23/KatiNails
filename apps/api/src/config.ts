export interface Config {
  databaseUrl: string;
  supabaseUrl: string;
  supabaseSecretKey: string;
  /** Emisor (`iss`) que deben traer las sesiones. */
  jwtIssuer: string;
  turnstileSecretKey: string;
  allowedOrigins: string[];
  sentryDsn: string | undefined;
  isLocal: boolean;
}

type Environment = Readonly<Record<string, string | undefined>>;

// "kong" es la puerta de Supabase local, vista desde el contenedor de las funciones.
const LOCAL_HOSTS = ['127.0.0.1', 'localhost', 'kong'];
const TURNSTILE_TEST_KEY = /^[123]x0+/;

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
 * En local, los tokens llevan la dirección pública y no la de "kong". Fuera de local se ignora
 * `JWT_ISSUER`: `supabase secrets set` también sube los valores de config.toml.
 */
function jwtIssuer(env: Environment, supabaseUrl: string, isLocal: boolean): string {
  const issuer = isLocal ? optional(env, 'JWT_ISSUER') : undefined;
  if (issuer) parseUrl('JWT_ISSUER', issuer, ['https:', 'http:']);
  return issuer ?? `${supabaseUrl}/auth/v1`;
}

/** Lee y comprueba la configuración. Con un valor malo, la API no arranca. */
export function loadConfig(env: Environment): Config {
  const supabaseUrl = required(env, 'SUPABASE_URL');
  const { hostname, origin } = parseUrl('SUPABASE_URL', supabaseUrl, ['https:', 'http:']);
  const isLocal = LOCAL_HOSTS.includes(hostname);

  const databaseUrl = required(env, 'DATABASE_URL');
  parseUrl('DATABASE_URL', databaseUrl, ['postgresql:', 'postgres:']);

  const turnstileSecretKey = required(env, 'TURNSTILE_SECRET_KEY');
  if (!isLocal && TURNSTILE_TEST_KEY.test(turnstileSecretKey)) {
    throw new ConfigError('TURNSTILE_SECRET_KEY', 'es una llave de prueba');
  }

  const sentryDsn = optional(env, 'SENTRY_DSN');
  if (sentryDsn) parseUrl('SENTRY_DSN', sentryDsn, ['https:']);

  return {
    databaseUrl,
    supabaseUrl: origin,
    supabaseSecretKey: secretKey(env),
    jwtIssuer: jwtIssuer(env, origin, isLocal),
    turnstileSecretKey,
    allowedOrigins: parseOrigins(required(env, 'ALLOWED_ORIGINS')),
    sentryDsn,
    isLocal,
  };
}
