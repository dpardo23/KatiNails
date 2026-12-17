// Spike T-04, prueba 33: Web Push con VAPID desde una Edge Function. Se borra al cerrar la prueba.
import * as webpush from '@negrel/webpush';

const env = (name: string): string => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
};
const b64urlToBytes = (s: string) =>
  Uint8Array.from(
    atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)),
    (c) => c.charCodeAt(0),
  );
const bytesToB64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

// Llaves en formato Web Push (punto público sin comprimir y d privado, base64url) a JWK.
const pub = b64urlToBytes(env('VAPID_PUBLIC_KEY'));
const x = bytesToB64url(pub.slice(1, 33));
const y = bytesToB64url(pub.slice(33, 65));
const vapidKeys = await webpush.importVapidKeys({
  publicKey: { kty: 'EC', crv: 'P-256', x, y, ext: true },
  privateKey: { kty: 'EC', crv: 'P-256', x, y, d: env('VAPID_PRIVATE_KEY'), ext: true },
});
const appServer = await webpush.ApplicationServer.new({
  contactInformation: 'mailto:avisos@katinails.com',
  vapidKeys,
});
const token = env('SPIKE_PUSH_TOKEN');
const origin = env('ALLOWED_ORIGINS');
const cors = {
  'access-control-allow-origin': origin,
  'access-control-allow-headers': 'content-type, x-spike-token',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const same = async (a: string, b: string) => {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (!(await same(req.headers.get('x-spike-token') ?? '', token)))
    return new Response('no autorizado', { status: 401, headers: cors });
  const { subscription, message } = (await req.json()) as {
    subscription: webpush.PushSubscription;
    message: string;
  };
  const started = performance.now();
  try {
    await appServer
      .subscribe(subscription)
      .pushTextMessage(JSON.stringify({ title: 'Katinails', body: message }), {
        ttl: 3600,
        urgency: webpush.Urgency.High,
      });
    return Response.json(
      { sent: true, ms: Math.round(performance.now() - started), deno: Deno.version.deno },
      { headers: cors },
    );
  } catch (e) {
    return Response.json({ sent: false, error: String(e) }, { status: 502, headers: cors });
  }
});
