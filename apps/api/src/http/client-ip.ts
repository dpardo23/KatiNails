const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?!$)|$)){4}$/;
const IPV6_CHARACTERS = /^[0-9a-f:.]+$/i;
const IPV6_GROUPS = 8;

/** Los 8 grupos de una IPv6, sin ceros a la izquierda; `undefined` si no es válida. */
function ipv6Groups(value: string): string[] | undefined {
  if (!IPV6_CHARACTERS.test(value) || !URL.canParse(`http://[${value}]/`)) return undefined;
  // La URL la deja en una sola forma: comprimida, en minúsculas y con la IPv4 final en hexadecimal.
  const [head = '', tail] = new URL(`http://[${value}]/`).hostname.slice(1, -1).split('::');
  const split = (part: string) => (part === '' ? [] : part.split(':'));
  if (tail === undefined) return split(head);
  const [before, after] = [split(head), split(tail)];
  const zeros = IPV6_GROUPS - before.length - after.length;
  return [...before, ...Array.from({ length: zeros }, () => '0'), ...after];
}

/** Una IPv4 tal cual. Una IPv6, por su /64: es lo mínimo que recibe una sola conexión. */
function normalizeIp(value: string): string | undefined {
  if (IPV4.test(value)) return value;
  const groups = ipv6Groups(value);
  if (!groups) return undefined;
  if (groups.slice(0, 6).join(':') === '0:0:0:0:0:ffff') {
    const bytes = groups.slice(6).flatMap((group) => {
      const number = parseInt(group, 16);
      return [number >> 8, number & 0xff];
    });
    return bytes.join('.');
  }
  return `${groups.slice(0, 4).join(':')}::/64`;
}

/**
 * IP de quien llama, o `undefined` si no hay una válida. `x-forwarded-for` lo puede inventar
 * cualquiera: solo se acepta en local, donde no está Cloudflare.
 */
export function clientIp(
  header: (name: string) => string | undefined,
  trustForwardedFor: boolean,
): string | undefined {
  const forwarded = trustForwardedFor ? header('x-forwarded-for')?.split(',')[0] : undefined;
  const value = header('cf-connecting-ip') ?? forwarded;
  return value === undefined ? undefined : normalizeIp(value.trim());
}
