import type { Device } from '../ports/repositories.ts';

type Rules = readonly (readonly [name: string, pattern: RegExp])[];

// El orden importa: casi todos los navegadores dicen ser también Chrome o Safari.
const BROWSERS: Rules = [
  ['Edge', /\bEdg(e|A|iOS)?\//],
  ['Opera', /\bOPR\//],
  ['Samsung Internet', /\bSamsungBrowser\//],
  ['Firefox', /\b(Firefox|FxiOS)\//],
  ['Chrome', /\b(Chrome|CriOS)\//],
  ['Safari', /\bSafari\//],
];
const SYSTEMS: Rules = [
  ['Android', /\bAndroid\b/],
  ['iOS', /\b(iPhone|iPad|iPod)\b/],
  ['Windows', /\bWindows\b/],
  ['macOS', /\bMac OS X\b/],
  ['Linux', /\bLinux\b/],
];
const TYPES: Rules = [
  ['tablet', /\biPad\b|\bTablet\b|\bAndroid\b(?!.*\bMobile\b)/],
  ['mobile', /\bMobi/],
  ['desktop', /\b(Windows|Mac OS X|Linux)\b/],
];

const UNKNOWN = 'unknown';
const match = (rules: Rules, userAgent: string) =>
  rules.find(([, pattern]) => pattern.test(userAgent))?.[0] ?? UNKNOWN;

/** Tipo de dispositivo, sistema y navegador. Sin versiones ni el `User-Agent` completo. */
export function parseDevice(userAgent = ''): Device {
  return {
    type: match(TYPES, userAgent),
    os: match(SYSTEMS, userAgent),
    browser: match(BROWSERS, userAgent),
  };
}
