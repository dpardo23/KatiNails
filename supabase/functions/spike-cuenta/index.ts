// Spike T-08 (no se fusiona): registro e inicio de sesión por la API, sin dependencias.
// POST /registrations: verifica Turnstile en la API y crea la usuaria con la API de administración.
// POST /sessions: verifica Turnstile en la API y pide la sesión a Auth con la llave secreta, que no
// pasa por el captcha de Auth (el token de Turnstile solo se puede validar una vez).
const AUTH = `${Deno.env.get('SUPABASE_URL')}/auth/v1`;
const SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
// Llave secreta de prueba pública de Cloudflare: siempre da éxito (no es un secreto).
const TURNSTILE_TEST_SECRET = '1x0000000000000000000000000000000AA';

type Body = { email?: string; password?: string; turnstileToken?: string };
const json = (status: number, body: unknown) => Response.json(body, { status });

async function turnstileOk(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const form = new FormData();
  form.append('secret', TURNSTILE_TEST_SECRET);
  form.append('response', token);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) return false;
  return ((await res.json()) as { success?: boolean }).success === true;
}

async function passwordGrant(body: Body) {
  return await fetch(`${AUTH}/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: SECRET,
      authorization: `Bearer ${SECRET}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ email: body.email, password: body.password }),
  });
}

Deno.serve(async (req) => {
  const path = new URL(req.url).pathname.replace(/^.*\/spike-cuenta/, '');
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return json(400, { error: 'validation_failed' });
  }
  if (req.method !== 'POST' || body === null) return json(400, { error: 'validation_failed' });

  if (path === '/registrations') {
    if (!(await turnstileOk(body.turnstileToken))) return json(400, { error: 'captcha_failed' });
    const created = await fetch(`${AUTH}/admin/users`, {
      method: 'POST',
      headers: {
        apikey: SECRET,
        authorization: `Bearer ${SECRET}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        email: body.email,
        password: body.password,
        // Auth no deja iniciar sesión con el correo sin confirmar: se confirma en Auth y la
        // verificación propia (código de 6 dígitos) vive en el perfil.
        email_confirm: true,
        app_metadata: { origin: 'api' },
      }),
    });
    if (!created.ok) return json(created.status, { error: 'auth', detail: await created.json() });
    // Sesión para que la clienta quede dentro (ADR-0055, punto 6).
    const session = await passwordGrant(body);
    return json(session.status, await session.json());
  }

  if (path === '/sessions') {
    if (!(await turnstileOk(body.turnstileToken))) return json(400, { error: 'captcha_failed' });
    const session = await passwordGrant(body);
    const data = (await session.json()) as Record<string, unknown>;
    if (!session.ok) return json(session.status, { error: 'invalid_credentials', detail: data });
    return json(200, data);
  }

  return json(404, { error: 'not_found' });
});
