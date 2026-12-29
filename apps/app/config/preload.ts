export interface Chunk {
  fileName: string;
  isEntry: boolean;
  facadeModuleId: string | null;
  imports: string[];
}

const ROUTES = ['/login', '/register', '/recover'];
/** Límite de Cloudflare por línea de `_headers`. */
const MAX_LINE = 2000;

/** Los archivos dados y todo lo que importan. Los `import()` no cuentan: quizá nunca se piden. */
function withImports(chunks: readonly Chunk[], names: readonly string[]): Set<string> {
  const found = new Set(names);
  // Un Set también recorre lo que se le agrega durante el recorrido.
  for (const name of found) {
    chunks.find(({ fileName }) => fileName === name)?.imports.forEach((file) => found.add(file));
  }
  return found;
}

/** Reglas de `_headers` que piden las piezas de una ruta junto con el HTML, sin esperar a `index`. */
export function buildPreloadRules(chunks: readonly Chunk[]): string {
  const entries = chunks.filter(({ isEntry }) => isEntry).map(({ fileName }) => fileName);
  const alreadyAsked = withImports(chunks, entries);

  const rules = ROUTES.flatMap((route) => {
    const piece = chunks.find(({ facadeModuleId }) =>
      facadeModuleId?.endsWith(`/src/routes${route}.tsx?tsr-split=component`),
    );
    if (piece === undefined) throw new Error(`No aparece la pieza de la ruta ${route}`);
    const files = [...withImports(chunks, [piece.fileName])].filter(
      (file) => !alreadyAsked.has(file),
    );
    const line = `  Link: ${files.map((file) => `</${file}>; rel=modulepreload`).join(', ')}`;
    if (line.length > MAX_LINE) {
      throw new Error(`El Link de ${route} pasa los ${String(MAX_LINE)} caracteres de Cloudflare`);
    }
    return [route, line, `${route}/`, line];
  });
  return ['', '# Piezas de la ruta: bajan junto con el HTML', ...rules, ''].join('\n');
}
