// Edge Function `api`: envuelve la app de Hono de apps/api. Corre en Deno.
import { createApi } from '../../../apps/api/src/main.ts';

// La da el runtime de Supabase: deja terminar una tarea después de responder.
declare const EdgeRuntime: { waitUntil(task: Promise<unknown>): void } | undefined;

const api = createApi({
  env: Deno.env.toObject(),
  runInBackground: (task) => {
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(task);
  },
});

Deno.serve(api.fetch);
