import { runLocal } from './local-cli.ts';

const CONTAINER = 'supabase_edge_runtime_katinails-v2';
const ATTEMPTS = 20;
const WAIT_MS = 250;

/** Línea JSON que la API escribe por solicitud. */
interface RequestLog {
  request_id: string;
  duration_ms: number;
  external_ms: number;
}

function parseLine(line: string): Partial<RequestLog> {
  // El runtime puede anteponer el nivel a la línea.
  const start = line.indexOf('{');
  if (start < 0) return {};
  try {
    return JSON.parse(line.slice(start, line.lastIndexOf('}') + 1)) as Partial<RequestLog>;
  } catch {
    return {};
  }
}

/**
 * Registros del runtime desde un momento: el texto completo y la línea de cada solicitud pedida.
 * Espera a que lleguen todas, porque el contenedor escribe después de responder.
 */
export async function readEdgeLogs(since: Date, requestIds: string[]) {
  let raw = '';
  let requests: RequestLog[] = [];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const args = ['logs', '--since', since.toISOString(), CONTAINER];
    const { stdout, stderr } = await runLocal('docker', args);
    raw = `${stdout}\n${stderr}`;
    const lines = raw.split('\n').map(parseLine);
    requests = requestIds.flatMap((id) => {
      const found = lines.find((line) => line.request_id === id && line.duration_ms !== undefined);
      return found ? [found as RequestLog] : [];
    });
    if (requests.length === requestIds.length) break;
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  }
  return { raw, requests };
}
