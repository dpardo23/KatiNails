// Utilidades de las tareas de secretos. Reglas:
// - Un valor nunca se imprime ni se pasa como argumento (quedaría en `ps` y en el historial).
// - Los errores nombran la variable y la entrada, nunca el valor.
// - La bóveda se cierra al terminar (bw lock).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'smol-toml';

export const ROOT = process.env.PROYECTO_RAIZ ?? process.cwd();

// bw corre en Node: en esta red, IPv6 lo deja esperando hasta ETIMEDOUT o "error sending request"
// (guía 1). Se prefiere IPv4 solo para los procesos que lanzan estas tareas, sin tocar el sistema.
const IPV4_FIRST = '--dns-result-order=ipv4first';
const childEnv = {
  ...process.env,
  NODE_OPTIONS: (process.env.NODE_OPTIONS ?? '').includes(IPV4_FIRST)
    ? process.env.NODE_OPTIONS
    : `${process.env.NODE_OPTIONS ?? ''} ${IPV4_FIRST}`.trim(),
};
const FOLDER = 'Katinails';
const ATTEMPTS = 4;

export function fail(message) {
  console.error(`FALLA  ${message}`);
  process.exit(1);
}

// Ctrl+C (SIGINT) y SIGTERM llegan también al hijo que esté corriendo. Mientras dure un spawnSync,
// Node no puede atender la señal: su función recién correría al final de la tarea, que seguiría
// con los reintentos y creando secretos. Por eso, si el hijo murió por una de esas señales (o salió con
// 130), la tarea sale aquí mismo con process.exit, que dispara 'exit' y cierra la bóveda.
const SIGNAL_EXIT_CODES = { SIGINT: 130, SIGTERM: 143 };
function exitIfInterrupted(result) {
  const code = SIGNAL_EXIT_CODES[result.signal] ?? (result.status === 130 ? 130 : undefined);
  if (code !== undefined) process.exit(code);
}

/** Espera `seconds` segundos; Ctrl+C durante la espera termina la tarea. */
export function pause(seconds) {
  exitIfInterrupted(spawnSync('sleep', [String(seconds)]));
}

/** Corre un comando sin shell. La entrada estándar puede llevar un valor secreto. */
// Con capture: false, la salida y los errores del comando se ven en la terminal.
// `env` suma variables (por ejemplo, un token) sin pasarlas como argumento.
export function run(command, args, { input, capture = true, env = {} } = {}) {
  const output = capture ? 'pipe' : 'inherit';
  const result = spawnSync(command, args, {
    env: { ...childEnv, ...env },
    input,
    encoding: 'utf8',
    stdio: [input === undefined ? 'ignore' : 'pipe', output, output],
  });
  if (result.error) fail(`no se pudo ejecutar ${command}: ${result.error.message}`);
  exitIfInterrupted(result);
  return result;
}

/** Lee una sección del mapa infra/secretos.toml (por ejemplo "github.staging"). */
export function readSection(path) {
  const map = parse(readFileSync(join(ROOT, 'infra', 'secretos.toml'), 'utf8'));
  const section = path.split('.').reduce((node, key) => node?.[key], map);
  if (section === undefined || typeof section !== 'object')
    fail(`no existe la sección [${path}] en infra/secretos.toml`);
  return Object.entries(section).map(([name, source]) => {
    const separator = source.indexOf(':');
    if (separator === -1) fail(`origen inválido para ${name} en [${path}]`);
    return { name, kind: source.slice(0, separator), where: source.slice(separator + 1) };
  });
}

/** Lee la salida JSON de bw. Vacía o rota (bóveda cerrada, red caída) termina con un mensaje claro. */
function parseJson(text, empty) {
  if (!text?.trim()) return empty;
  try {
    return JSON.parse(text);
  } catch {
    return fail('bw devolvió una respuesta que no es JSON (¿bóveda cerrada o red caída?)');
  }
}

/**
 * Corre bw y devuelve su salida. Sin red, bw termina con error o sin salida: se vuelve a intentar con
 * espera creciente y, si sigue igual, se corta nombrando la red (no una carpeta o entrada "que falta").
 */
function bw(args) {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const result = run('bw', args);
    if (result.status === 0) return result.stdout;
    if (attempt < ATTEMPTS) {
      console.warn(`AVISO  bw ${args[0]}: falló el intento ${attempt} de ${ATTEMPTS} (¿red?)`);
      pause(attempt * 2);
    }
  }
  return fail(
    `bw ${args[0]} falló ${ATTEMPTS} veces: revisa la conexión y vuelve a correr la tarea`,
  );
}

/** Acceso a la carpeta «Katinails» de Bitwarden. Exige BW_SESSION en esta terminal. */
export function openVault() {
  const closed = 'la bóveda está cerrada. Corre: export BW_SESSION="$(bw unlock --raw)"';
  if (!process.env.BW_SESSION) fail(closed);
  // Cada tarea cierra la bóveda al terminar, así que la sesión de la tarea anterior ya no sirve.
  if (parseJson(run('bw', ['status']).stdout, {}).status !== 'unlocked') fail(closed);
  // fail() termina con process.exit, que salta los finally de las tareas: el cierre se engancha a
  // la salida del proceso para que la bóveda nunca quede abierta, termine como termine.
  let locked = false;
  const lock = () => {
    if (locked) return;
    locked = true;
    // spawnSync directo, sin run(): lock corre dentro de 'exit', y ahí un process.exit (de fail o de
    // exitIfInterrupted, por un segundo Ctrl+C) saltaría las limpiezas que vienen después, como el
    // archivo temporal de secretos:supabase. detached: en su propio grupo de procesos, un segundo
    // Ctrl+C en la terminal no corta el cierre de la bóveda.
    spawnSync('bw', ['lock'], { env: childEnv, stdio: 'ignore', detached: true });
  };
  process.once('exit', lock);
  // Node no dispara 'exit' con Ctrl+C (SIGINT) ni con SIGTERM si nadie los atiende: se atienden aquí
  // para que la salida pase por process.exit y la bóveda se cierre también en esos casos. Si la
  // señal llega con un hijo corriendo, la corta exitIfInterrupted (la función de la señal llegaría tarde).
  for (const [signal, code] of [
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ]) {
    process.once(signal, () => process.exit(code));
  }
  bw(['sync', '--quiet']);
  const folders = parseJson(bw(['list', 'folders', '--search', FOLDER]), []);
  const folder = folders.find((item) => item.name === FOLDER);
  if (!folder)
    fail(
      `no existe la carpeta «${FOLDER}» en Bitwarden: créala y guarda ahí las entradas de infra/secretos.toml`,
    );
  const listItems = () => parseJson(bw(['list', 'items', '--folderid', folder.id]), []);
  const byName = new Map(listItems().map((item) => [item.name, item]));
  return {
    /** Indica si la entrada `entry` ya existe en la carpeta. */
    has(entry) {
      return byName.has(entry);
    },
    /** Crea una nota segura con campos ocultos. Los valores van por la entrada estándar. */
    create(entry, fields) {
      const item = {
        type: 2,
        secureNote: { type: 0 },
        name: entry,
        folderId: folder.id,
        notes: null,
        fields: Object.entries(fields).map(([name, value]) => ({ name, value, type: 1 })),
      };
      const encoded = Buffer.from(JSON.stringify(item), 'utf8').toString('base64');
      // La red falla a ratos ("error sending request"). Antes de reintentar se sincroniza y se
      // revisa si la entrada se creó igual, para no duplicarla.
      for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        if (run('bw', ['create', 'item'], { input: encoded }).status === 0) {
          byName.set(entry, item);
          return;
        }
        pause(attempt * 2);
        bw(['sync', '--quiet']);
        if (listItems().some((existing) => existing.name === entry)) {
          byName.set(entry, item);
          return;
        }
        console.warn(`AVISO  «${entry}»: falló el intento ${attempt} de ${ATTEMPTS}`);
      }
      fail(`Bitwarden no pudo crear «${entry}» tras ${ATTEMPTS} intentos (red)`);
    },
    /** Devuelve el valor del campo oculto `name` de la entrada `entry`, o undefined si falta. */
    field(entry, name) {
      return byName.get(entry)?.fields?.find((field) => field.name === name)?.value ?? undefined;
    },
    lock,
  };
}

/** Obtiene los valores de una sección. Avisa lo que falta sin cortar el resto (regla 3). */
export function resolveSection(entries, vault, extra = {}) {
  const values = new Map();
  const missing = [];
  for (const { name, kind, where } of entries) {
    let value;
    if (kind === 'bitwarden') value = vault?.field(where, name);
    else if (kind === 'fijo') value = where;
    else if (kind in extra) value = extra[kind](where);
    else fail(`origen "${kind}" no admitido para ${name}`);
    if (value === undefined || value === '') missing.push(`${name} (${kind}:${where})`);
    else values.set(name, value);
  }
  for (const item of missing) console.warn(`AVISO  falta ${item}`);
  return values;
}
