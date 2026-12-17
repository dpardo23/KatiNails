// Spike T-04, prueba 25: aviso nativo por FCM (HTTP v1) a la usuaria con sesión. Se borra al cerrar la prueba.
const env = (name: string): string => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
};
const account = JSON.parse(env('FCM_SERVICE_ACCOUNT')) as {
  client_email: string;
  private_key: string;
  project_id: string;
};
const cors = {
  'access-control-allow-origin': 'https://localhost',
  'access-control-allow-headers': 'authorization, content-type, apikey',
  'access-control-allow-methods': 'POST, OPTIONS',
  vary: 'Origin',
};
const b64url = (data: ArrayBuffer | string) =>
  btoa(typeof data === 'string' ? data : String.fromCharCode(...new Uint8Array(data)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

// Token de acceso de Google con la cuenta de servicio (JWT RS256 firmado con Web Crypto).
const googleToken = async () => {
  const pem = account.private_key.replace(/-----[^-]+-----/g, '').replace(/\s/g, '');
  const key = await crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(
    JSON.stringify({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 600,
    }),
  )}`;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(unsigned),
  );
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${b64url(signature)}`,
    }),
  });
  if (!res.ok) throw new Error(`google token ${String(res.status)}`);
  return ((await res.json()) as { access_token: string }).access_token;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  // Solo con una sesión real: Auth de staging valida el token.
  const user = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, {
    headers: {
      authorization: req.headers.get('authorization') ?? '',
      apikey: req.headers.get('apikey') ?? '',
    },
  });
  if (!user.ok) return new Response('no autorizado', { status: 401, headers: cors });
  let token: string;
  try {
    ({ token } = (await req.json()) as { token: string });
    if (typeof token !== 'string' || token.length > 4096) throw new Error();
  } catch {
    return new Response('cuerpo inválido', { status: 400, headers: cors });
  }
  const started = performance.now();
  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${await googleToken()}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token,
          notification: {
            title: 'Katinails',
            body: `Prueba 25 · ${new Date().toISOString().slice(11, 19)} UTC`,
          },
          android: { priority: 'high' },
        },
      }),
    },
  );
  return Response.json(
    { fcm: res.status, ms: Math.round(performance.now() - started) },
    { status: res.ok ? 200 : 502, headers: cors },
  );
});
