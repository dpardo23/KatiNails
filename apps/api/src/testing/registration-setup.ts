import { createApp } from '../app.ts';
import { ApiError } from '../errors.ts';
import type { AuthGateway, NewUser, RequestLog, SessionVerifier } from '../ports/services.ts';
import { createSecrets } from '../secrets.ts';
import { InMemoryUnitOfWork } from './in-memory-unit-of-work.ts';

export const APP_ORIGIN = 'https://app.example.com';
export const ANDROID_ORIGIN = 'https://localhost';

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

  async signIn({ email }: { email: string }) {
    await Promise.resolve();
    this.before('signIn');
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

const CLIENT_TOKEN = 'token-de-clienta';
/** Encabezados de una clienta con sesión, para el verificador en memoria. */
export const clientSession = { Authorization: `Bearer ${CLIENT_TOKEN}` };

const inMemorySessions: SessionVerifier = {
  verify: (token) =>
    Promise.resolve(token === CLIENT_TOKEN ? { userRole: 'client', aal: 'aal1' } : undefined),
};

/** La app con todos sus adaptadores en memoria. */
export function setUp({ sessions = inMemorySessions }: { sessions?: SessionVerifier } = {}) {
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
  const lines: string[] = [];
  const reports: RequestLog[] = [];
  const app = createApp({
    unitOfWork,
    auth,
    sessions,
    captcha: {
      verify: (token, key) => {
        captcha.calls += 1;
        return captcha.verify(token, key);
      },
    },
    secrets: createSecrets('llave secreta de prueba'),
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
  /** Envía el formulario con llave, IP y ficha nuevas, salvo que se indiquen. */
  async function submit(
    body: unknown = form,
    {
      key = crypto.randomUUID(),
      headers = {},
    }: { key?: string; headers?: Record<string, string> } = {},
  ) {
    requests += 1;
    const sent = new Headers({
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
      'CF-Connecting-IP': `10.0.0.${String(requests)}`,
      Origin: APP_ORIGIN,
    });
    for (const [name, value] of Object.entries(headers)) sent.set(name, value);
    const res = await app.request('/api/registrations', {
      method: 'POST',
      headers: sent,
      body: typeof body === 'string' ? body : JSON.stringify(withOwnToken(body, key)),
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, body: JSON.parse(text) as unknown };
  }
  return { app, unitOfWork, auth, captcha, lines, reports, submit };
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
