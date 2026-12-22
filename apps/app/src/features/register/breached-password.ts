const RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const PREFIX_LENGTH = 5;
const TIMEOUT_MS = 3000;

type BreachResult = 'breached' | 'safe' | 'unknown';

async function sha1(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

/** Busca el resto de la huella. Las líneas de relleno llevan cero apariciones y no cuentan. */
function isListed(body: string, suffix: string): boolean {
  return body.split('\n').some((line) => {
    const [candidate, count] = line.trim().split(':');
    return candidate === suffix && Number(count) > 0;
  });
}

async function ask(password: string): Promise<BreachResult> {
  try {
    const hash = await sha1(password);
    const response = await fetch(`${RANGE_URL}${hash.slice(0, PREFIX_LENGTH)}`, {
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return 'unknown';
    return isListed(await response.text(), hash.slice(PREFIX_LENGTH)) ? 'breached' : 'safe';
  } catch {
    return 'unknown';
  }
}

/**
 * Consulta Have I Been Pwned: solo sale del teléfono el comienzo de la huella. Recuerda la última
 * respuesta, así salir del campo y enviar no consultan dos veces. Si el servicio falla, no bloquea.
 */
export class BreachedPasswords {
  #last: { password: string; result: Promise<BreachResult> } | undefined;
  #breached: string | undefined;

  readonly isBreached = (password: string): boolean => password === this.#breached;

  async check(password: string): Promise<BreachResult> {
    if (this.#last?.password !== password) this.#last = { password, result: ask(password) };
    const asked = this.#last;
    const result = await asked.result;
    // Mientras tanto pudo preguntar por otra contraseña: esa respuesta es la que vale.
    if (this.#last === asked) {
      if (result === 'breached') this.#breached = password;
      if (result === 'unknown') this.#last = undefined;
    }
    return result;
  }

  /** Olvida las contraseñas al borrar los campos. */
  forget(): void {
    this.#last = undefined;
    this.#breached = undefined;
  }
}
