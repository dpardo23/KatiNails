import type { Session } from '@katinails/contracts';
import type { Locale } from '@katinails/domain';
import {
  createClient,
  isAuthRetryableFetchError,
  type Session as OpenSession,
} from '@supabase/supabase-js';
import type { AccountNotice } from './account-notice.ts';
import { atMost } from './at-most.ts';
import { SESSION_KEY } from './session-key.ts';
import { roleOf } from './session-role.ts';
import { SessionStorage } from './session-storage.ts';

// Este módulo trae supabase-js, que es pesado: se importa con `import()` cuando hace falta.
const storage = new SessionStorage(localStorage, sessionStorage);
const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { storage, storageKey: SESSION_KEY, detectSessionInUrl: false } },
);

/** Solo comprueba sesiones nuevas. No guarda nada: una respuesta tardía no toca la abierta. */
const checker = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
);

/** Lo más que se espera la comprobación de una sesión nueva (ms). */
const CHECK_LIMIT = 10_000;

/** Sin un rol de persona, cierra la sesión de este dispositivo y devuelve `true`. */
function closeWithoutRole({ access_token }: Pick<OpenSession, 'access_token'>): boolean {
  if (roleOf(access_token)) return false;
  // Borra lo guardado antes de llamar al servidor: el aviso no espera a la red.
  void supabase.auth.signOut({ scope: 'local' });
  return true;
}

/** Deja la sesión iniciada, salvo que después haya empezado otro envío: `superseded`. */
export async function openSession(
  session: Session,
  keep: boolean,
  isLatest: () => boolean,
): Promise<'opened' | 'failed' | 'unreachable' | 'role_missing' | 'superseded'> {
  try {
    const checked = await atMost(CHECK_LIMIT, checker.auth.getUser(session.access_token));
    if (!isLatest()) return 'superseded';
    // Estado 0: no hubo respuesta. Un 5xx sí es una respuesta del servidor.
    if (checked?.error?.status === 0) return 'unreachable';
    const user = checked?.data.user;
    if (!user) return 'failed';
    // A mano y no con `setSession`, que guardaría también cuando la respuesta llega tarde.
    storage.start(SESSION_KEY, JSON.stringify({ ...session, user }), keep);
    return closeWithoutRole(session) ? 'role_missing' : 'opened';
  } catch {
    // Por ejemplo, el navegador no deja guardar datos.
    return 'failed';
  }
}

/** Olvida la sesión de un token que el servidor ya no acepta. No hay nada que cerrar allá. */
export function forgetSession(accessToken: string): void {
  storage.forget(SESSION_KEY, accessToken);
}

/** Token para llamar a la API, o `undefined` si ya no hay sesión. Sin red para renovarlo, lanza. */
export async function readAccessToken(): Promise<string | undefined> {
  const { data, error } = await supabase.auth.getSession();
  if (error && isAuthRetryableFetchError(error)) throw error;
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
  if (!data?.email || data.email_verified_at !== null) return null;
  return { kind: 'unverified_email', email: data.email };
}
