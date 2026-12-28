import { expect } from 'vitest';
import { localStatus } from './auth.ts';

interface Tokens {
  access_token: string;
  refresh_token: string;
}

/** Solicitud a Supabase Auth como la hace la app. No falla si la respuesta es un error. */
async function postAuth(path: string, body: object, headers: Record<string, string> = {}) {
  const { API_URL, PUBLISHABLE_KEY } = await localStatus();
  return fetch(`${API_URL}/auth/v1${path}`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

const refresh = (refreshToken: string) =>
  postAuth('/token?grant_type=refresh_token', { refresh_token: refreshToken });

/** Cierra solo la sesión de ese token de acceso. */
export async function logout(accessToken: string): Promise<void> {
  const res = await postAuth('/logout?scope=local', {}, { Authorization: `Bearer ${accessToken}` });
  expect(res.status).toBe(204);
}

/** Renueva la sesión y devuelve el token de renovación nuevo. */
export async function rotate(refreshToken: string): Promise<string> {
  const res = await refresh(refreshToken);
  expect(res.status).toBe(200);
  const tokens = (await res.json()) as Tokens;
  expect(Boolean(tokens.access_token)).toBe(true);
  expect(Boolean(tokens.refresh_token)).toBe(true);
  expect(tokens.refresh_token === refreshToken).toBe(false);
  return tokens.refresh_token;
}

/** Supabase Auth rechaza el token de renovación con ese error y no entrega ningún token. */
export async function expectNoRefresh(refreshToken: string, code: string): Promise<void> {
  const res = await refresh(refreshToken);
  const body = (await res.json()) as { error_code?: string };
  // Solo los nombres de los campos: si la prueba falla, los tokens no se imprimen.
  expect(Object.keys(body)).not.toContain('access_token');
  expect(Object.keys(body)).not.toContain('refresh_token');
  expect({ status: res.status, code: body.error_code }).toEqual({ status: 400, code });
}
