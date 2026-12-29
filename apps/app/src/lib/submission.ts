import type { ApiError } from '@katinails/contracts';
import type { Locale } from '@katinails/domain';
import { isFinalRejection } from './api.ts';
import { hashHex } from './hash.ts';

/** Lo que se lee de un resultado: el resto es de cada comando. */
interface Outcome {
  kind: string;
  error?: ApiError;
}

type Send<T> = (body: string, key: string) => Promise<T>;

interface Attempt {
  key: string;
  turnstileToken: string;
  locale: Locale;
  /** Huella del cuerpo. El cuerpo no se guarda porque lleva la contraseña. */
  fingerprint: string;
}

interface Request {
  /** Arma el cuerpo con lo que hay en la pantalla y una ficha de Turnstile. */
  compose: (turnstileToken: string, locale: Locale) => string;
  /** Idioma que se ve. Cambiarlo no es cambiar los datos: un reintento sigue con el que se envió. */
  locale: Locale;
  /** Pide una ficha nueva; `null` si Turnstile no la dio. */
  nextToken: () => Promise<string | null>;
}

/**
 * Elige la llave de cada envío. Los mismos datos después de una falla repiten la llave, la ficha y
 * el cuerpo, así la API reconoce el intento; cualquier cambio estrena llave. Si la contraseña se
 * borró de la pantalla y la persona la escribe igual, la huella coincide y el intento continúa.
 */
export class Submission<T extends Outcome> {
  readonly #send: Send<T>;
  #attempt: Attempt | undefined;

  constructor(send: Send<T>) {
    this.#send = send;
  }

  /** Idioma del intento en curso: con ese queda la cuenta. */
  get sentLocale(): Locale | undefined {
    return this.#attempt?.locale;
  }

  /** Lo que se envió ya no sirve: los mismos datos estrenan llave. */
  forget(): void {
    this.#attempt = undefined;
  }

  async submit({ compose, locale, nextToken }: Request): Promise<T | { kind: 'no_token' }> {
    const previous = this.#attempt;
    if (previous) {
      const body = compose(previous.turnstileToken, previous.locale);
      if ((await hashHex('SHA-256', body)) === previous.fingerprint) {
        const outcome = await this.#deliver(body, previous);
        // El comando no se hizo y la ficha ya se había usado: sigue con una nueva.
        const isSpentToken =
          outcome.kind === 'rejected' && outcome.error?.error === 'captcha_failed';
        if (!isSpentToken) return outcome;
      }
    }

    const turnstileToken = await nextToken();
    if (turnstileToken === null) return { kind: 'no_token' };
    const body = compose(turnstileToken, locale);
    return this.#deliver(body, {
      key: crypto.randomUUID(),
      turnstileToken,
      locale,
      fingerprint: await hashHex('SHA-256', body),
    });
  }

  async #deliver(body: string, attempt: Attempt): Promise<T> {
    this.#attempt = attempt;
    const outcome = await this.#send(body, attempt.key);
    if (isFinalRejection(outcome)) this.#attempt = undefined;
    return outcome;
  }
}
