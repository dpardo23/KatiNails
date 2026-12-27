// Edge Function `outbox-dispatch`: envía los eventos del outbox. Corre en Deno.
import { createOutboxDispatch } from '../../../apps/api/src/dispatch-main.ts';

// La da el runtime de Supabase: deja terminar una tarea después de responder.
declare const EdgeRuntime: { waitUntil(task: Promise<unknown>): void } | undefined;

const dispatch = createOutboxDispatch({
  env: Deno.env.toObject(),
  runInBackground: (task) => {
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(task);
  },
});

Deno.serve(dispatch.fetch);
