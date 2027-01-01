import type { Session } from '@katinails/contracts';
import type { Locale } from '@katinails/domain';
import {
  createClient,
  isAuthRetryableFetchError,
  type Session as OpenSession,
  type User,
} from '@supabase/supabase-js';
import type { AccountNotice } from './account-notice.ts';
import { atMost } from './at-most.ts';
import { discardDraftOfOthers } from './draft.ts';
import { discardStaleOnboarding } from './onboarding.ts';
import { SESSION_KEY, sessionStore } from './session-key.ts';
import { roleOf } from './session-role.ts';
import { rememberDeparture, syncTabAccount, tabAccount } from './tab-account.ts';

// Este módulo trae supabase-js, que es pesado: se importa con `import()` cuando hace falta.
const storage = sessionStore();
const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      storage: {
        getItem: (key) => storage.getItem(key),
        setItem: (key, value) => {
          storage.setItem(key, value);
        },
        // La app cierra las sesiones por su cuenta: supabase-js solo borra la que el servidor rechazó.
        removeItem: (key) => {
          if (storage.getItem(key) !== null) rememberDeparture('expired');
          storage.removeItem(key);
          discardStaleOnboarding();
        },
      },
      storageKey: SESSION_KEY,
      detectSessionInUrl: false,
    },
  },
);

/** Comprueba sesiones nuevas y revoca las cerradas. No guarda nada: no toca la abierta. */
const checker = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    // La primera solicitud sale aunque la persona cierre la app justo después.
    global: { fetch: (input, init) => fetch(input, { ...init, keepalive: true }) },
  },
);

/** Lo más que se espera la comprobación de una sesión nueva (ms). */
const CHECK_LIMIT = 10_000;

type Tokens = Pick<OpenSession, 'access_token' | 'refresh_token'>;

/**
 * Renueva una sesión que ya se cerró aquí, solo para poder revocarla. Va aparte de supabase-js, que
 * insiste y se queda con la sesión nueva.
 */
async function renewClosedSession({ refresh_token }: Tokens): Promise<string | undefined> {
  const response = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({ refresh_token }),
      keepalive: true,
    },
  );
  if (!response.ok) return undefined;
  return ((await response.json()) as Partial<Tokens>).access_token;
}

/** Cierra en el servidor esa sesión, sin tocar las otras de la cuenta ni lo guardado. */
export async function revokeSession(session: Tokens): Promise<void> {
  const { error } = await checker.auth.admin.signOut(session.access_token, 'local');
  // Con el token vencido el servidor no la cierra. Decide él: el reloj del teléfono puede fallar.
  if (error?.status !== 401 && error?.status !== 403) return;
  const accessToken = await renewClosedSession(session);
  if (accessToken !== undefined) await checker.auth.admin.signOut(accessToken, 'local');
}

/** Sin un rol de persona, cierra la sesión de este dispositivo y devuelve `true`. */
function closeWithoutRole(session: Tokens): boolean {
  if (roleOf(session.access_token)) return false;
  // Borra lo guardado antes de llamar al servidor: el aviso no espera a la red.
  storage.forget(SESSION_KEY, session.access_token);
  discardStaleOnboarding();
  revokeSession(session).catch(() => undefined);
  return true;
}

/** La sesión llegó tarde: se cierra en el servidor, sin esperar. */
function discardSession(session: Tokens): 'superseded' {
  revokeSession(session).catch(() => undefined);
  return 'superseded';
}

/** Deja la sesión iniciada, salvo que después haya empezado otro envío: `superseded`. */
export async function openSession(
  session: Session,
  keep: boolean,
  isLatest: () => boolean,
): Promise<'opened' | 'failed' | 'unreachable' | 'role_missing' | 'superseded'> {
  if (!isLatest()) return discardSession(session);
  try {
    const checked = await atMost(CHECK_LIMIT, checker.auth.getUser(session.access_token));
    if (!isLatest()) return discardSession(session);
    // Estado 0: no hubo respuesta. Un 5xx sí es una respuesta del servidor.
    if (checked?.error?.status === 0) return 'unreachable';
    const user = checked?.data.user;
    if (!user) return 'failed';
    // A mano y no con `setSession`, que guardaría también cuando la respuesta llega tarde.
    const replaced = storage.start(SESSION_KEY, JSON.stringify({ ...session, user }), keep);
    for (const old of replaced) revokeSession(JSON.parse(old) as Tokens).catch(() => undefined);
    syncTabAccount();
    rememberDeparture(undefined);
    discardDraftOfOthers(tabAccount());
    return closeWithoutRole(session) ? 'role_missing' : 'opened';
  } catch {
    // Por ejemplo, el navegador no deja guardar datos.
    return 'failed';
  }
}

/** Olvida la sesión de un token que el servidor ya no acepta. No hay nada que cerrar allá. */
export function forgetSession(accessToken: string): void {
  const isRemoved = storage.forget(SESSION_KEY, accessToken);
  if (!isRemoved) return;
  rememberDeparture('expired');
  discardStaleOnboarding();
}

/** Token para llamar a la API, o `undefined` si ya no hay sesión. Sin red para renovarlo, lanza. */
export async function readAccessToken(): Promise<string | undefined> {
  const { data, error } = await supabase.auth.getSession();
  if (error && isAuthRetryableFetchError(error)) throw error;
  return data.session?.access_token;
}

/**
 * Renueva la sesión aunque aquí parezca vigente. `undefined` si el servidor la rechaza. Sin red, o si
 * hay que esperar, lanza.
 */
export async function renewAccessToken(): Promise<string | undefined> {
  const { data, error } = await supabase.auth.refreshSession();
  if (error && (isAuthRetryableFetchError(error) || error.status === 429)) throw error;
  return data.session?.access_token;
}

/** Idioma de la cuenta. Sin fila o con cualquier falla, `undefined`: no se sabe. */
export async function readAccountLocale(): Promise<Locale | undefined> {
  const { data } = await supabase
    .from('profiles')
    .select('locale')
    .maybeSingle<{ locale: Locale }>();
  return data?.locale;
}

/**
 * Documentos vigentes que la clienta no aceptó, sin comprobar su forma. Sin sesión, lanza. Si la base
 * no acepta el token, renueva la sesión y lee una vez más: pasa con el reloj del teléfono atrasado.
 */
export async function readPendingLegalDocuments(): Promise<unknown> {
  const read = () =>
    supabase.from('my_pending_legal_documents').select('document, version, effective_at, summary');
  const accessToken = await readAccessToken();
  let answer = await read();
  if (answer.status === 401 && accessToken !== undefined) {
    if (await renewAccessToken()) answer = await read();
    // supabase-js la conserva porque aquí parece vigente. Sin borrarla, no se podría pedir entrar.
    else forgetSession(accessToken);
  }
  if (answer.error) throw answer.error;
  return answer.data;
}

const isGoogleUser = ({ app_metadata: { provider, providers } }: User) =>
  provider === 'google' || (providers ?? []).includes('google');

/** Lo que la persona con sesión tiene que saber de su cuenta, o `null` si no falta nada. */
export async function readAccountNotice(): Promise<AccountNotice | null> {
  const { data: auth, error: authError } = await supabase.auth.getSession();
  // Por ejemplo, sin red para renovarla: la sesión sigue guardada y se vuelve a intentar.
  if (authError) throw authError;
  if (!auth.session) return null;
  // No hubo solicitud a la API: el código es el de la cuenta, que soporte puede buscar.
  if (closeWithoutRole(auth.session)) return { kind: 'role_missing', code: auth.session.user.id };
  // El personal no reserva ni compra: la API no le acepta verificar el correo.
  if (roleOf(auth.session.access_token) !== 'client') return null;
  const { data, error } = await supabase
    .from('profile_contacts')
    .select('email, email_verified_at')
    .maybeSingle<{ email: string | null; email_verified_at: string | null }>();
  if (error) throw error;
  // Solo Google abre una cuenta sin perfil. Otra sin su fila no lo puede crear: se queda como está.
  if (!data && isGoogleUser(auth.session.user)) return { kind: 'profile_missing' };
  if (!data?.email || data.email_verified_at !== null) return null;
  return { kind: 'unverified_email', email: data.email };
}
