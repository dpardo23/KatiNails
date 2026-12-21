import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { apiUrl } from './api.ts';

const run = promisify(execFile);
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MAX_BUFFER = 64 * 1024 * 1024;
const LOCAL_HOSTS = ['127.0.0.1', 'localhost'];

/** Corre un comando sin shell, desde la raíz del repositorio. */
export function runLocal(file: string, args: string[]) {
  // La base y los registros que se observan son los locales: con una API remota, «no hay cuenta»
  // pasaría sin haber mirado la base correcta.
  if (!LOCAL_HOSTS.includes(new URL(apiUrl).hostname)) {
    throw new Error('Estas pruebas miran la base local: ACCEPTANCE_API_URL debe ser local.');
  }
  return run(file, args, {
    cwd: ROOT,
    maxBuffer: MAX_BUFFER,
    env: {
      ...process.env,
      // Turborepo no pasa estas variables: sin ellas la CLI escribe fuera del proyecto.
      SUPABASE_HOME: process.env['SUPABASE_HOME'] ?? `${ROOT}.herramientas/supabase`,
      SUPABASE_TELEMETRY_DISABLED: '1',
      DO_NOT_TRACK: '1',
    },
  });
}
