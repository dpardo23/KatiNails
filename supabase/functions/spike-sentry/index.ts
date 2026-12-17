// Spike T-04, prueba 32: ¿@sentry/deno funciona en el runtime de Supabase?
// No envía nada: el evento se atrapa en beforeSend y se devuelve. Se borra al cerrar la prueba.
import * as Sentry from '@sentry/deno';

const captured: unknown[] = [];
let initError = '';
try {
  Sentry.init({
    dsn: 'https://public@o0.ingest.sentry.io/0',
    defaultIntegrations: false,
    beforeSend(event) {
      captured.push({
        message: event.exception?.values?.[0]?.value,
        runtime: event.contexts?.runtime,
      });
      return null;
    },
  });
} catch (e) {
  initError = String(e);
}

Deno.serve(async () => {
  let captureError = '';
  try {
    Sentry.captureException(new Error('spike-sentry'));
    await Sentry.flush(2000);
  } catch (e) {
    captureError = String(e);
  }
  return Response.json({
    deno: Deno.version,
    initError,
    captureError,
    captured: captured.slice(-1),
  });
});
