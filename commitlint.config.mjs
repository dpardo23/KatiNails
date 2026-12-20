// Conventional Commits. El mismo archivo en el hook y en el CI.
const SCOPES = [
  'app',
  'web',
  'api',
  'android',
  'db',
  'domain',
  'ui',
  'auth',
  'reservas',
  'pagos',
  'citas',
  'fidelidad',
  'membresias',
  'tienda',
  'finanzas',
  'oficina',
  'inventario',
  'cotizador',
  'avisos',
  'ayuda',
  'infra',
  'ci',
  'deps',
  'docs',
  'adr',
  'repo',
];

// Solo se admiten estos pies: ningún Co-authored-by ni otro pie.
const ALLOWED_TRAILERS = /^(Refs|BREAKING CHANGE)$/;

// Los commits de Dependabot (pie Signed-off-by y ámbito deps-dev) no siguen estas reglas.
// Su PR se fusiona con squash y el título queda como mensaje.
// Un Co-authored-by nunca se exime.
const isDependabot = (message) =>
  /^Signed-off-by: dependabot\[bot\] <support@github\.com>$/m.test(message) &&
  !/^co-authored-by:/im.test(message);

// Tres fusiones de Dependabot de antes de ADR-0068: al reescribir develop (20 dic 2026) les quitó
// el pie Signed-off-by y su título pasa de 72 caracteres. Lista cerrada: ningún commit nuevo entra aquí.
const HISTORICAL_HEADERS = new Set([
  'build(deps): bump the menores-y-parches group across 1 directory with 2 updates (#1)',
  'build(deps): bump the menores-y-parches group across 1 directory with 5 updates (#23)',
  'build(deps): bump the menores-y-parches group across 1 directory with 23 updates (#34)',
]);
const isHistorical = (message) =>
  HISTORICAL_HEADERS.has(message.split('\n')[0] ?? '') && !/^co-authored-by:/im.test(message);

export default {
  extends: ['@commitlint/config-conventional'],
  ignores: [isDependabot, isHistorical],
  rules: {
    'scope-enum': [2, 'always', SCOPES],
    // En su lugar va subject-no-leading-capital: admite siglas e identificadores (RLS, HU-RES-001).
    'subject-case': [0],
    'subject-no-leading-capital': [2, 'always'],
    // 72 caracteres sin contar el « (#NN)» que GitHub suma al título al fusionar con squash: en el
    // cierre (develop hacia main) se revisan de nuevo esos commits.
    'header-max-length': [0],
    'header-max-length-sin-pr': [2, 'always', 72],
    'body-max-line-length': [2, 'always', 100],
    'only-allowed-trailers': [2, 'always'],
  },
  plugins: [
    {
      rules: {
        'header-max-length-sin-pr': ({ header }, _when, max = 72) => {
          const length = (header ?? '').replace(/ \(#\d+\)$/, '').length;
          return [
            length <= max,
            `el título tiene ${String(length)} caracteres sin el « (#NN)» final; el máximo es ${String(max)}`,
          ];
        },
        // Rechaza "Agrega algo" y "AGREGA ALGO"; admite "agrega RLS", "HU-RES-001 reserva" y "T-01 algo".
        'subject-no-leading-capital': ({ subject }) => {
          const text = subject ?? '';
          const capitalized = /^\p{Lu}\p{Ll}/u.test(text);
          const shouting = /\p{L}{2,}/u.test(text) && !/\p{Ll}/u.test(text);
          return [
            !capitalized && !shouting,
            'el asunto empieza en minúscula (se admiten siglas e identificadores: RLS, HU-RES-001)',
          ];
        },
        'only-allowed-trailers': ({ raw, footer }) => {
          // Pies = líneas "Token: valor" del pie. Co-authored-by se rechaza en cualquier línea.
          const footerLines = (footer ?? '').split('\n');
          const bad = footerLines.filter((line) => {
            const match = /^([A-Za-z][A-Za-z-]*(?: [A-Z]+)?):\s/.exec(line);
            return match !== null && !ALLOWED_TRAILERS.test(match[1] ?? '');
          });
          const coauthor = (raw ?? '').split('\n').filter((line) => /^co-authored-by:/i.test(line));
          const all = [...new Set([...bad, ...coauthor])];
          return [all.length === 0, `pie no permitido: ${all.join(' | ')}`];
        },
      },
    },
  ],
};
