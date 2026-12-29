import { sessionSchema } from '@katinails/contracts';
import { ApiError, ServiceError } from '../../errors.ts';
import type { AuthGateway } from '../../ports/services.ts';
import { settleSignIns } from '../../sign-in-settle.ts';

const TIMEOUT_MS = 10_000;
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const SERVER_ERROR = 500;

interface Options {
  supabaseUrl: string;
  secretKey: string;
  fetch?: typeof fetch;
}

/** Supabase Auth con la llave secreta. Ningún detalle de sus respuestas sale de aquí. */
export function createAuthGateway({
  supabaseUrl,
  secretKey,
  fetch: request = fetch,
}: Options): AuthGateway {
  const headers = {
    'Content-Type': 'application/json',
    apikey: secretKey,
    // Las llaves nuevas no son un JWT: van solo en `apikey`.
    ...(secretKey.startsWith('sb_') ? {} : { Authorization: `Bearer ${secretKey}` }),
  };

  async function call(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: object) {
    let status: number;
    let data: unknown;
    try {
      const response = await request(`${supabaseUrl}/auth/v1${path}`, {
        method,
        headers,
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      data = await response.json().catch(() => null);
    } catch {
      throw new ServiceError('auth', 'unreachable');
    }
    const errorCode = (data as { error_code?: unknown } | null)?.error_code;
    return { ok: status >= 200 && status < 300, status, data, errorCode };
  }

  const unexpected = (action: string, status: number) =>
    new ServiceError('auth', `${action}:${String(status)}`);

  const requestSession = (credentials: Parameters<AuthGateway['signIn']>[0]) =>
    call('POST', '/token?grant_type=password', credentials);

  function readSession({ ok, status, data }: Awaited<ReturnType<typeof call>>) {
    if (!ok) throw unexpected('sign_in', status);
    const session = sessionSchema.safeParse(data);
    if (!session.success) throw unexpected('invalid_session', status);
    return session.data;
  }

  /** La sesión y, aparte, el id de su cuenta. */
  function readAccountSession(result: Awaited<ReturnType<typeof call>>) {
    const session = readSession(result);
    const accountId = (result.data as { user?: { id?: unknown } | null }).user?.id;
    if (typeof accountId !== 'string') throw unexpected('invalid_session', result.status);
    return { accountId, session };
  }

  return {
    async createUser({ id, email, password, keyMark }) {
      const user = {
        id,
        email,
        password,
        // La verificación propia del correo vive en el perfil, no en Auth.
        email_confirm: true,
        // Si Auth la crea pero responde con error, el reintento la reconoce como propia.
        app_metadata: { origin: 'api', idempotency_mark: keyMark },
      };
      let result = await call('POST', '/admin/users', user);
      // Dos altas a la vez con el mismo correo: Auth responde 500 a la segunda. Al repetir, ya
      // encuentra a la primera y dice que el correo existe.
      if (result.status >= SERVER_ERROR) result = await call('POST', '/admin/users', user);
      const { ok, status, errorCode } = result;
      if (errorCode === 'email_exists') throw new ApiError('email_taken');
      if (!ok) throw unexpected('create_user', status);
    },

    async deleteUser(id) {
      const { ok, status } = await call('DELETE', `/admin/users/${id}`);
      if (!ok && status !== NOT_FOUND) throw unexpected('delete_user', status);
    },

    async changePassword(id, password) {
      const change = () => call('PUT', `/admin/users/${id}`, { password });
      let result = await change();
      // Guardarla otra vez cierra también las sesiones que se estaban abriendo.
      if (result.ok) {
        await settleSignIns();
        result = await change();
      }
      const { ok, status } = result;
      if (!ok) throw unexpected('change_password', status);
    },

    async signIn(credentials) {
      return readSession(await requestSession(credentials));
    },

    async openSession(credentials) {
      const result = await requestSession(credentials);
      const { status, errorCode } = result;
      if (status === BAD_REQUEST && errorCode === 'invalid_credentials') {
        throw new ApiError('invalid_credentials');
      }
      return readAccountSession(result);
    },

    async openGoogleSession({ idToken, nonce }) {
      const credentials = { provider: 'google', id_token: idToken, nonce };
      const result = await call('POST', '/token?grant_type=id_token', credentials);
      return result.status === FORBIDDEN ? undefined : readAccountSession(result);
    },
  };
}
