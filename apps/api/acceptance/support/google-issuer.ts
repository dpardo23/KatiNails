// cspell:ignore addext jwks keyout newkey nginx openresty subj
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import type { TestProject } from 'vitest/node';
import { localStatus } from './auth.ts';
import { runLocal } from './local-cli.ts';

// Emisor de Google de prueba, solo en la red de Docker de Supabase local y sin puertos publicados.
// Supabase Auth lee de Google las llaves con las que revisa cada token, y esa dirección no se puede
// configurar: aquí responde un nginx con los mismos nombres y con llaves nuevas en cada corrida.

const ISSUER = 'katinails-google-issuer';
const AUTH = 'supabase_auth_katinails-v2';
const KONG = 'supabase_kong_katinails-v2';
const TLS_NAMES = ['accounts.google.com', 'www.googleapis.com'];
// El tercero es para la API, que lee las llaves por HTTP: http://google-issuer/oauth2/v3/certs
const ALIASES = [...TLS_NAMES, 'google-issuer'];
const ATTEMPTS = 60;
const WAIT_MS = 500;

export interface GoogleSigner {
  kid: string;
  privateKey: string;
}

declare module 'vitest' {
  interface ProvidedContext {
    googleSigner: GoogleSigner;
  }
}

const docker = async (...args: string[]) => (await runLocal('docker', args)).stdout.trim();

const inspect = (container: string, format: string) =>
  docker('inspect', '--format', format, container);

/** Espera hasta que `isReady` se cumpla `times` veces seguidas. */
async function waitFor(what: string, isReady: () => Promise<boolean>, times = 1): Promise<void> {
  let streak = 0;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    streak = (await isReady().catch(() => false)) ? streak + 1 : 0;
    if (streak === times) return;
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  }
  throw new Error(`${what} no responde.`);
}

const DISCOVERY = {
  issuer: 'https://accounts.google.com',
  authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  token_endpoint: 'https://oauth2.googleapis.com/token',
  jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
  id_token_signing_alg_values_supported: ['RS256'],
};

const nginxConf = (jwks: object) => `
  events {}
  error_log /dev/stderr;
  pid /tmp/google-issuer.pid;
  http {
    access_log off;
    default_type application/json;
    server {
      listen 80;
      listen 443 ssl;
      ssl_certificate /google-issuer/tls.pem;
      ssl_certificate_key /google-issuer/tls.key;
      location = /.well-known/openid-configuration { return 200 '${JSON.stringify(DISCOVERY)}'; }
      location = /oauth2/v3/certs { return 200 '${JSON.stringify(jwks)}'; }
    }
  }`;

const START =
  'exec $(command -v nginx || echo /usr/local/openresty/nginx/sbin/nginx)' +
  ' -c /google-issuer/nginx.conf -g "daemon off;"';

/** Levanta el emisor con esas llaves y deja su certificado entre los que Supabase Auth acepta. */
async function startIssuer(jwks: object): Promise<void> {
  const files = await mkdtemp(`${tmpdir()}/katinails-google-`);
  try {
    await writeFile(`${files}/nginx.conf`, nginxConf(jwks));
    await runLocal('openssl', [
      ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1'],
      ...['-subj', '/CN=accounts.google.com'],
      ...['-addext', `subjectAltName=${TLS_NAMES.map((name) => `DNS:${name}`).join()}`],
      ...['-keyout', `${files}/tls.key`, '-out', `${files}/tls.pem`],
    ]);
    const networks = '{{range $name, $_ := .NetworkSettings.Networks}}{{println $name}}{{end}}';
    const [network = ''] = (await inspect(AUTH, networks)).split('\n');
    // La imagen de Kong ya está en la máquina y trae nginx: no se descarga nada.
    await docker(
      ...['create', '--rm', '--pull', 'never', '--name', ISSUER, '--user', '0'],
      ...['--network', network, ...ALIASES.flatMap((alias) => ['--network-alias', alias])],
      ...['--entrypoint', 'sh', await inspect(KONG, '{{.Config.Image}}'), '-c', START],
    );
    await docker('cp', files, `${ISSUER}:/google-issuer`);
    await docker('start', ISSUER);
    await docker('cp', `${files}/tls.pem`, `${AUTH}:/etc/ssl/certs/${ISSUER}.pem`);
  } finally {
    await rm(files, { recursive: true, force: true });
  }
}

/** Reinicia Supabase Auth, que lee los certificados solo al arrancar, y espera a que responda. */
async function restartAuth(): Promise<void> {
  const { API_URL, PUBLISHABLE_KEY } = await localStatus();
  await docker('restart', AUTH);
  const isReady = async () => {
    const headers = { apikey: PUBLISHABLE_KEY };
    return (await fetch(`${API_URL}/auth/v1/health`, { headers })).ok;
  };
  await waitFor('Supabase Auth, después de reiniciarlo,', isReady, 5);
}

export async function teardown(): Promise<void> {
  // Con `--force`, que no exista no es un error.
  await docker('rm', '--force', ISSUER);
}

export async function setup(project: TestProject): Promise<void> {
  try {
    await teardown();
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const kid = randomUUID();
    const jwk = { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' };
    await startIssuer({ keys: [jwk] });
    const certs = ['wget', '-qO-', 'http://google-issuer/oauth2/v3/certs'];
    const isServing = async () => (await docker('exec', AUTH, ...certs)).includes(kid);
    await waitFor('El emisor de Google de prueba', isServing);
    await restartAuth();
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    project.provide('googleSigner', { kid, privateKey: pem });
  } catch (error) {
    await teardown().catch(() => undefined);
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`No se pudo preparar el emisor de Google: ${reason}`, { cause: error });
  }
}
