// Guardia de las pruebas de aceptación. La corre el CI en cada PR.
// Uso: BASE=<sha> HEAD=<sha> RAMA=<rama del PR> ORIGEN=<repositorio de la rama> REPO=<este repositorio> \
//      node scripts/guardia-de-aceptacion.mjs
//
// Reglas por tipo de rama:
// - test/…            Solo toca pruebas de aceptación y su soporte. Toda prueba nueva va con `.fails`,
//                     salvo la que ya pasa: lleva `// Ya pasa: <motivo>` en la línea anterior.
// - feature/, tech/, fix/
//                     No agrega, borra ni cambia pruebas de aceptación. Solo puede quitar `.fails`
//                     (`test.fails(` → `test(`). Tampoco toca el soporte, los workflows, esta guardia, turbo.json
//                     ni el script test:acceptance de los package.json.
//                     feature/HU-… y tech/T-… dejan sin `.fails` todas las pruebas de su propio identificador
//                     (archivos `<id>.acceptance.ts` o `<id>-….acceptance.ts`): ni una a medias ni ninguna.
// - ci/…              Puede cambiar el soporte, los workflows y esta guardia, no las pruebas.
// - hotfix/…, develop Sin restricciones: un hotfix urge y develop solo trae PR ya revisados.
// - el resto          No toca nada de aceptación.
// Una rama de un fork, o sin ORIGEN, no tiene permisos por su nombre, sea cual sea: no toca las pruebas,
// su soporte ni lo que decide cómo corren.
import { execFileSync } from 'node:child_process';

const { BASE, HEAD, RAMA, ORIGEN, REPO } = process.env;
if (!BASE || !HEAD || !RAMA) {
  console.error('FALLA: faltan BASE, HEAD o RAMA.');
  process.exit(2);
}

const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// Se compara contra el punto donde la rama sale de la base, igual que el diff del PR.
const MERGE_BASE = git('merge-base', BASE, HEAD).trim();

const ACCEPTANCE_DIR = /^apps\/[^/]+\/acceptance\//;
const isAcceptanceTest = (path) => ACCEPTANCE_DIR.test(path) && path.endsWith('.acceptance.ts');
const isAcceptanceSupport = (path) => ACCEPTANCE_DIR.test(path) && !isAcceptanceTest(path);
// Lo que decide cómo corren las pruebas de aceptación. El CI corre esta guardia desde la base del PR,
// así que una rama no puede cambiar las reglas con las que se la revisa.
const PIPELINE_FILES = new Set([
  'scripts/guardia-de-aceptacion.mjs',
  'scripts/probar-guardia-de-aceptacion.sh',
  'turbo.json',
]);
const isPipeline = (path) => path.startsWith('.github/') || PIPELINE_FILES.has(path);
const isPackageJson = (path) =>
  path === 'package.json' || /^(apps|packages)\/[^/]+\/package\.json$/.test(path);
// El script `test:acceptance` de un package.json (o undefined si el archivo o el script no existen).
const acceptanceScript = (ref, path) => {
  try {
    return JSON.parse(git('show', `${ref}:${path}`)).scripts?.['test:acceptance'];
  } catch {
    return undefined;
  }
};
// `test.fails(` e `it.fails(` pasan a `test(` e `it(`.
const FAILS_MARKER = /\b(test|it)\.fails\(/g;
const removeFailsMarker = (text) => text.replace(FAILS_MARKER, '$1(');
// Identificador de la historia o del ítem técnico de una rama feature/ o tech/ (o null).
const branchId = (branch) =>
  /^(?:feature\/(HU-[A-Z]+-\d{3})|tech\/(T-\d{2}))-/.exec(branch)?.slice(1).find(Boolean) ?? null;
const basename = (path) => path.slice(path.lastIndexOf('/') + 1);
// Una prueba nueva sin `.fails`: `test(`, `it(`, `test.only(`, `test.skip(`, etc.
const PLAIN_TEST = /^\+\s*(test|it)(\.(?!fails\()\w+)?\(/;
// La excepción: lo que prueba ya funciona, y la línea anterior dice por qué. No vale con `.skip` ni `.only`.
const PASSING_TEST = /^\+\s*(test|it)\(/;
const PASSING_REASON = /^\+\s*\/\/ Ya pasa: \S/;

// Con -z, git no escapa las rutas: sin eso, una con tilde o ñ llega entre comillas y no coincide con nada.
const fields = git('diff', '--name-status', '--no-renames', '-z', `${BASE}...${HEAD}`).split('\0');
const changes = [];
for (let i = 0; i + 1 < fields.length; i += 2) {
  changes.push({ status: fields[i] ?? '', path: fields[i + 1] ?? '' });
}

const errors = [];
const kind = RAMA.split('/')[0];
// Sin ORIGEN (por ejemplo, un fork borrado) la rama cuenta como ajena.
const isOwnBranch = Boolean(ORIGEN) && ORIGEN === REPO;

if (!isOwnBranch) {
  for (const { path } of changes) {
    if (
      ACCEPTANCE_DIR.test(path) ||
      isPipeline(path) ||
      (isPackageJson(path) && acceptanceScript(MERGE_BASE, path) !== acceptanceScript(HEAD, path))
    ) {
      errors.push(`${path}: una rama de otro repositorio no toca la aceptación ni cómo corre.`);
    }
  }
} else if (RAMA === 'develop' || kind === 'hotfix') {
  const touched = changes.filter(({ path }) => ACCEPTANCE_DIR.test(path));
  if (touched.length > 0 && kind === 'hotfix') {
    console.log(`::warning::El hotfix cambia ${String(touched.length)} archivo(s) de aceptación.`);
  }
} else if (kind === 'test') {
  for (const { status, path } of changes) {
    if (!ACCEPTANCE_DIR.test(path)) {
      errors.push(`${path}: una rama test/ solo toca pruebas de aceptación y su soporte.`);
      continue;
    }
    if (status === 'D' || !isAcceptanceTest(path)) continue;
    const lines = git('diff', '--unified=0', `${BASE}...${HEAD}`, '--', path).split('\n');
    for (const [index, line] of lines.entries()) {
      if (!PLAIN_TEST.test(line)) continue;
      const text = line.slice(1).trim();
      if (PASSING_TEST.test(line) && PASSING_REASON.test(lines[index - 1] ?? '')) {
        console.log(`::notice::${path}: prueba que ya pasa: ${text}`);
      } else {
        errors.push(`${path}: prueba nueva sin \`.fails\`: ${text}`);
      }
    }
  }
} else if (['feature', 'tech', 'fix'].includes(kind)) {
  for (const { status, path } of changes) {
    if (isAcceptanceSupport(path) || isPipeline(path)) {
      errors.push(`${path}: se cambia en una rama ci/ o test/, no en la implementación.`);
    } else if (
      isPackageJson(path) &&
      acceptanceScript(MERGE_BASE, path) !== acceptanceScript(HEAD, path)
    ) {
      errors.push(
        `${path}: el script test:acceptance se cambia en una rama ci/, no en la implementación.`,
      );
    } else if (isAcceptanceTest(path)) {
      if (status !== 'M') {
        errors.push(`${path}: la implementación no agrega ni borra pruebas de aceptación.`);
        continue;
      }
      const before = removeFailsMarker(git('show', `${MERGE_BASE}:${path}`));
      const after = git('show', `${HEAD}:${path}`);
      if (before !== after) {
        errors.push(`${path}: el único cambio permitido es quitar \`.fails\`.`);
      }
    }
  }
  // La implementación deja en verde todas las pruebas de su historia: un `.fails` que queda pasa
  // el CI fallando, y el escenario se daría por hecho sin estarlo.
  const id = branchId(RAMA);
  if (id) {
    const own = git('ls-tree', '-r', '-z', '--name-only', HEAD)
      .split('\0')
      .filter(
        (path) =>
          isAcceptanceTest(path) &&
          (basename(path).startsWith(`${id}.`) || basename(path).startsWith(`${id}-`)),
      );
    for (const path of own) {
      const left = git('show', `${HEAD}:${path}`).match(FAILS_MARKER)?.length ?? 0;
      if (left > 0) {
        errors.push(
          `${path}: quedan ${String(left)} prueba(s) con \`.fails\`; la implementación las deja todas en verde.`,
        );
      }
    }
  }
} else {
  for (const { path } of changes) {
    if (isAcceptanceTest(path) || (kind !== 'ci' && isAcceptanceSupport(path))) {
      errors.push(`${path}: una rama ${kind}/ no toca las pruebas de aceptación.`);
    }
  }
}

if (errors.length > 0) {
  for (const error of errors) console.log(`::error::${error}`);
  process.exit(1);
}
console.log(
  `OK: la rama ${RAMA} respeta las reglas de aceptación (${String(changes.length)} archivos).`,
);
