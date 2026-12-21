const UNKNOWN = 'unknown';

/** IP de quien llama. Sin ninguna, todas comparten un mismo contador. */
export function clientIp(header: (name: string) => string | undefined): string {
  const candidates = [header('cf-connecting-ip'), header('x-forwarded-for')?.split(',')[0]];
  return candidates.map((ip) => ip?.trim()).find((ip) => ip !== undefined && ip !== '') ?? UNKNOWN;
}
