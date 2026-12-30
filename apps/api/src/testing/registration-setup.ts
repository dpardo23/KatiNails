import { createApp } from '../app.ts';
import { createEmailCodes } from '../email-codes.ts';
import { ApiError } from '../errors.ts';
import type {
  AuthGateway,
  GoogleTokenVerifier,
  NewUser,
  RequestLog,
  SessionVerifier,
} from '../ports/services.ts';
import { createSecrets } from '../secrets.ts';
import { InMemoryUnitOfWork } from './in-memory-unit-of-work.ts';

export const APP_ORIGIN = 'https://app.example.com';
export const ANDROID_ORIGIN = 'https://localhost';

export const SECRET_KEY = 'llave secreta de prueba';

export const form = {
  firstNames: 'Ana María',
  lastNames: 'Pérez Rojas',
  email: 'Ana.Perez@gmail.com',
  password: 'luna verde de enero',
  ageDeclaration: 'adult',
  acceptLegal: true,
  keepSession: false,
  locale: 'es',
  turnstileToken: 'ficha-de-prueba',
};

class InMemoryAuth implements AuthGateway {
  users = new Map<string, Omit<NewUser, 'id'>>();
  sessions = 0;
  /** Cuenta a la que Auth entra con Google. Sin ella, la base no le dio permiso. */
  googleAccountId: string | undefined = 'cuenta-de-google';
  /** Se llama antes de cada operación, para fallar a pedido. */
  before: (operation: keyof AuthGateway) => void = () => undefined;

  async createUser({ id, ...user }: NewUser) {
    await Promise.resolve();
    this.before('createUser');
    if ([...this.users.values()].some(({ email }) => email === user.email)) {
      throw new ApiError('email_taken');
    }
    this.users.set(id, user);
  }

  async deleteUser(id: string) {
    await Promise.resolve();
    this.before('deleteUser');
    this.users.delete(id);
  }

  async changePassword(id: string, password: string) {
    await Promise.resolve();
    this.before('changePassword');
    const user = this.users.get(id);
    if (!user) throw new Error('no user');
    this.users.set(id, { ...user, password });
  }

  async signIn({ email }: { email: string }) {
    await Promise.resolve();
    this.before('signIn');
    return this.newSession(email);
  }

  async openSession({ email, password }: { email: string; password: string }) {
    await Promise.resolve();
    this.before('openSession');
    const found = [...this.users].find(
      ([, user]) => user.email === email && user.password === password,
    );
    if (!found) throw new ApiError('invalid_credentials');
    return { accountId: found[0], session: this.newSession(email) };
  }

  async openGoogleSession({ idToken }: { idToken: string }) {
    await Promise.resolve();
    this.before('openGoogleSession');
    const accountId = this.googleAccountId;
    return accountId === undefined ? undefined : { accountId, session: this.newSession(idToken) };
  }

  private newSession(email: string) {
    this.sessions += 1;
    return {
      access_token: `access-${String(this.sessions)}-${email}`,
      refresh_token: 'refresh',
      expires_in: 3600,
      expires_at: 1_800_000_000,
      token_type: 'bearer',
    };
  }
}

/** La ficha del formulario de prueba, distinta por llave: igual en un reintento. */
function withOwnToken(body: unknown, key: string): unknown {
  const isDefault = (body as Partial<typeof form> | null)?.turnstileToken === form.turnstileToken;
  if (!isDefault) return body;
  return { ...(body as object), turnstileToken: `${form.turnstileToken}-${key.toLowerCase()}` };
}

/** Encabezados de una sesión, para el verificador en memoria. */
export const sessionOf = (userId: string, role = 'client') => ({
  Authorization: `Bearer ${role}:${userId}`,
});
export const clientSession = sessionOf('una-clienta');

const inMemorySessions: SessionVerifier = {
  verify: (token) => {
    const [userRole, userId] = token.split(':');
    return Promise.resolve(userId === undefined ? undefined : { userId, userRole, aal: 'aal2' });
  },
};

const noGoogle: GoogleTokenVerifier = { verify: () => Promise.resolve(undefined) };

interface SetUpOptions {
  sessions?: SessionVerifier;
  google?: GoogleTokenVerifier;
}

interface PostOptions {
  method?: 'POST' | 'PUT';
  key?: string;
  headers?: Record<string, string>;
}

/** La app con todos sus adaptadores en memoria. */
export function setUp({ sessions = inMemorySessions, google = noGoogle }: SetUpOptions = {}) {
  const unitOfWork = new InMemoryUnitOfWork();
  const auth = new InMemoryAuth();
  // Como Cloudflare: una ficha vale una vez, salvo que se repita con la misma llave.
  const usedTokens = new Map<string, string>();
  const captcha = {
    calls: 0,
    verify: (token: string, key: string): Promise<boolean> => {
      const usedWith = usedTokens.get(token) ?? key;
      usedTokens.set(token, key);
      return Promise.resolve(usedWith === key);
    },
  };
  const codes = createEmailCodes(SECRET_KEY);
  const lines: string[] = [];
  const reports: RequestLog[] = [];
  const app = createApp({
    unitOfWork,
    auth,
    sessions,
    google,
    captcha: {
      verify: (token, key) => {
        captcha.calls += 1;
        return captcha.verify(token, key);
      },
    },
    secrets: createSecrets(SECRET_KEY),
    codes,
    allowedOrigins: [APP_ORIGIN, ANDROID_ORIGIN],
    trustForwardedFor: false,
    writeLog: (line) => lines.push(line),
    reporter: {
      report: (log) => {
        reports.push(log);
        return Promise.resolve();
      },
    },
    runInBackground: (task) => {
      void task;
    },
  });

  let requests = 0;
  /** Envía un comando con llave e IP nuevas, salvo que se indiquen. */
  async function post(
    path: string,
    body: unknown,
    { method = 'POST', key = crypto.randomUUID(), headers = {} }: PostOptions = {},
  ) {
    requests += 1;
    const sent = new Headers({
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
      'CF-Connecting-IP': `10.0.0.${String(requests)}`,
      Origin: APP_ORIGIN,
    });
    for (const [name, value] of Object.entries(headers)) sent.set(name, value);
    const res = await app.request(`/api${path}`, {
      method,
      headers: sent,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, body: JSON.parse(text) as unknown };
  }
  /** Envía el formulario, con una ficha nueva si no se indica otra. */
  const submit = (body: unknown = form, options: PostOptions = {}) => {
    const { key = crypto.randomUUID() } = options;
    return post('/registrations', withOwnToken(body, key), { ...options, key });
  };
  return { app, unitOfWork, auth, captcha, codes, lines, reports, post, submit };
}

/** Falla la operación indicada, las veces indicadas. */
export function failing(target: string, error: Error, times = Infinity) {
  let left = times;
  return (operation: string) => {
    if (operation !== target || left <= 0) return;
    left -= 1;
    throw error;
  };
}
