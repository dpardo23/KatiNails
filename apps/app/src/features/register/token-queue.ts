/** Ficha de Turnstile: sirve una sola vez, así que tomarla la gasta. */
export class TokenQueue {
  #token: string | null = null;
  #waiting: ((token: string | null) => void) | undefined;

  offer(token: string): void {
    if (this.#waiting) this.#waiting(token);
    else this.#token = token;
  }

  /** La ficha venció o el widget se reinició. */
  discard(): void {
    this.#token = null;
  }

  /** Turnstile falló: quien espera deja de esperar. */
  fail(): void {
    this.#token = null;
    this.#waiting?.(null);
  }

  /** Entrega la ficha, o espera a que llegue. `null` si no llega a tiempo. */
  take(timeoutMs: number): Promise<string | null> {
    const token = this.#token;
    this.#token = null;
    if (token !== null) return Promise.resolve(token);
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.#waiting?.(null), timeoutMs);
      this.#waiting = (value) => {
        clearTimeout(timer);
        this.#waiting = undefined;
        resolve(value);
      };
    });
  }
}
