import type { Session } from '@katinails/contracts';
import { createClient } from '@supabase/supabase-js';
import { SESSION_KEY } from './session-key.ts';
import { SessionStorage } from './session-storage.ts';

// Este módulo trae supabase-js, que es pesado: se importa con `import()` cuando hace falta.
const storage = new SessionStorage(localStorage, sessionStorage);
const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { storage, storageKey: SESSION_KEY, detectSessionInUrl: false } },
);

/** Deja la sesión iniciada. Devuelve `false` si no se pudo. */
export async function openSession(session: Session, keep: boolean): Promise<boolean> {
  storage.keepSession(keep);
  const { access_token, refresh_token } = session;
  try {
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    return error === null;
  } catch {
    // Por ejemplo, el navegador no deja guardar datos.
    return false;
  }
}

/** Correo que la clienta con sesión aún no verificó, o `null` si no falta nada. */
export async function readUnverifiedEmail(): Promise<string | null> {
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) return null;
  const { data, error } = await supabase
    .from('profile_contacts')
    .select('email, email_verified_at')
    .maybeSingle<{ email: string | null; email_verified_at: string | null }>();
  if (error) throw error;
  return data?.email_verified_at === null ? data.email : null;
}
