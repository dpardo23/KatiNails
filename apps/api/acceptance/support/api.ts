// URL de la API en Supabase local. En el CI y en local es la misma.
const DEFAULT_API_URL = 'http://127.0.0.1:56321/functions/v1/api';

export const apiUrl = process.env['ACCEPTANCE_API_URL'] ?? DEFAULT_API_URL;

/**
 * Lo responde el servidor local de funciones, no la API: retira cada proceso al gastar 1 s de CPU y
 * pierde el POST que llega en ese instante.
 */
export const LOST_REQUEST = 'Request failed due to an internal server error';
const MAX_ATTEMPTS = 3;

/** Solicitud HTTP real a la API (sin simulaciones). Solo repite la que el servidor local perdió. */
export async function callApi(path: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt += 1) {
    const res = await fetch(`${apiUrl}${path}`, init);
    if (res.status !== 500 || attempt === MAX_ATTEMPTS) return res;
    if (!(await res.clone().text()).includes(LOST_REQUEST)) return res;
  }
}
