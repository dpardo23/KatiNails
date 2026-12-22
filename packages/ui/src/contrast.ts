// Contraste de la paleta (WCAG 2.2) a partir de los colores del tema de Tailwind.

type Rgb = readonly [number, number, number];

const NAME = /^[\w-]+$/;
const VARIABLE = /^var\(--([\w-]+)\)$/;
const OKLCH = /^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)$/;
const HEX = /^#([\da-f]{6})$/i;

/** Quita los comentarios de CSS recorriendo el texto una sola vez. */
function stripComments(css: string): string {
  let clean = '';
  let index = 0;
  for (;;) {
    const start = css.indexOf('/*', index);
    if (start === -1) return clean + css.slice(index);
    clean += css.slice(index, start);
    const end = css.indexOf('*/', start + 2);
    if (end === -1) return clean;
    index = end + 2;
  }
}

/** Lee las variables `--nombre: valor;` de un CSS, sin comentarios. */
export function readVariables(css: string): Map<string, string> {
  const variables = new Map<string, string>();
  for (const declaration of stripComments(css).split(';')) {
    const colon = declaration.indexOf(':');
    const start = declaration.lastIndexOf('--', colon);
    if (colon === -1 || start === -1) continue;
    const name = declaration.slice(start + 2, colon);
    if (NAME.test(name)) variables.set(name, declaration.slice(colon + 1).trim());
  }
  return variables;
}

/** Valor final de una variable, siguiendo cada `var(--otra)`. */
export function resolveVariable(variables: Map<string, string>, name: string): string {
  const seen = new Set<string>();
  let current = name;
  for (;;) {
    if (seen.has(current)) throw new Error(`Variable circular: --${name}`);
    seen.add(current);
    const value = variables.get(current);
    if (value === undefined) throw new Error(`Falta la variable --${current}`);
    const reference = VARIABLE.exec(value)?.[1];
    if (reference === undefined) return value;
    current = reference;
  }
}

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function clamp(channel: number): number {
  return Math.min(1, Math.max(0, channel));
}

/** Color OKLCH o hexadecimal, en sRGB lineal de 0 a 1. */
export function toLinearRgb(color: string): Rgb {
  const hex = HEX.exec(color)?.[1];
  if (hex !== undefined) {
    const channels = [0, 2, 4].map((i) => srgbToLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
    return [channels[0] ?? 0, channels[1] ?? 0, channels[2] ?? 0];
  }
  const oklch = OKLCH.exec(color);
  if (oklch === null) throw new Error(`Color no soportado: ${color}`);
  const lightness = Number(oklch[1]) / 100;
  const chroma = Number(oklch[2]);
  const hue = (Number(oklch[3]) * Math.PI) / 180;
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function luminance([r, g, b]: Rgb): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste WCAG entre dos colores: de 1 a 21. */
export function contrastRatio(first: string, second: string): number {
  const x = luminance(toLinearRgb(first));
  const y = luminance(toLinearRgb(second));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
