import type { SendOutcome, SendRegistration } from './registration-api.ts';

interface Attempt {
  key: string;
  turnstileToken: string;
  /** Huella del cuerpo. El cuerpo no se guarda porque lleva la contraseña. */
  fingerprint: string;
}

interface Request {
  /** Arma el cuerpo con lo que hay en la pantalla y una ficha de Turnstile. */
  compose: (turnstileToken: string) => string;
  /** Pide una ficha nueva; `null` si Turnstile no la dio. */
  nextToken: () => Promise<string | null>;
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** La API rechazó el envío sin crear nada: el próximo empieza de cero. */
function isFinalRejection(outcome: SendOutcome): boolean {
  if (outcome.kind !== 'rejected') return false;
  return !['internal_error', 'request_in_progress'].includes(outcome.error.error);
}

/**
 * Elige la llave de cada envío. Los mismos datos después de una falla repiten la llave, la ficha y
 * el cuerpo, así la API reconoce el intento; cualquier cambio estrena llave. Si la contraseña se
 * borró de la pantalla y la persona la escribe igual, la huella coincide y el intento continúa.
 */
export class Submission {
  readonly #send: SendRegistration;
  #attempt: Attempt | undefined;

  constructor(send: SendRegistration) {
    this.#send = send;
  }

  async submit({ compose, nextToken }: Request): Promise<SendOutcome | { kind: 'no_token' }> {
    const previous = this.#attempt;
    if (previous) {
      const body = compose(previous.turnstileToken);
      if ((await sha256(body)) === previous.fingerprint) {
        const outcome = await this.#deliver(body, previous);
        // La cuenta no llegó a crearse y la ficha ya se había usado: sigue con una nueva.
        const isSpentToken =
          outcome.kind === 'rejected' && outcome.error.error === 'captcha_failed';
        if (!isSpentToken) return outcome;
      }
    }

    const turnstileToken = await nextToken();
    if (turnstileToken === null) return { kind: 'no_token' };
    const body = compose(turnstileToken);
    return this.#deliver(body, {
      key: crypto.randomUUID(),
      turnstileToken,
      fingerprint: await sha256(body),
    });
  }

  async #deliver(body: string, attempt: Attempt): Promise<SendOutcome> {
    this.#attempt = attempt;
    const outcome = await this.#send(body, attempt.key);
    if (isFinalRejection(outcome)) this.#attempt = undefined;
    return outcome;
  }
}
