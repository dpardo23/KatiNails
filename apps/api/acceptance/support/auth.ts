import { runLocal } from './local-cli.ts';

interface LocalStatus {
  API_URL: string;
  PUBLISHABLE_KEY: string;
}

let status: Promise<LocalStatus> | undefined;

// Las llaves locales se leen una sola vez y nunca se imprimen.
function localStatus(): Promise<LocalStatus> {
  status ??= runLocal('supabase', ['status', '-o', 'json']).then(
    ({ stdout }) => JSON.parse(stdout) as LocalStatus,
  );
  return status;
}

/** Usuaria a la que pertenece un token, según Supabase Auth. */
export async function authUser(accessToken: string): Promise<{ status: number; id?: string }> {
  const { API_URL, PUBLISHABLE_KEY } = await localStatus();
  const res = await fetch(`${API_URL}/auth/v1/user`, {
    headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${accessToken}` },
  });
  const { id } = (await res.json()) as { id?: string };
  return { status: res.status, ...(id === undefined ? {} : { id }) };
}
