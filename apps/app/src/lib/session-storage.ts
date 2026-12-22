type WebStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * Guarda la sesión en un solo lugar: el permanente si la persona quiso mantenerla, o el de la
 * pestaña, que se borra al cerrar el navegador. Una renovación se queda donde ya estaba.
 */
export class SessionStorage {
  readonly #permanent: WebStorage;
  readonly #temporary: WebStorage;

  constructor(permanent: WebStorage, temporary: WebStorage) {
    this.#permanent = permanent;
    this.#temporary = temporary;
  }

  #keep: boolean | undefined;

  /** Elige el lugar de la próxima sesión. */
  keepSession(keep: boolean): void {
    this.#keep = keep;
  }

  getItem(key: string): string | null {
    return this.#temporary.getItem(key) ?? this.#permanent.getItem(key);
  }

  setItem(key: string, value: string): void {
    const keep = this.#keep ?? this.#permanent.getItem(key) !== null;
    const [target, other] = keep
      ? [this.#permanent, this.#temporary]
      : [this.#temporary, this.#permanent];
    target.setItem(key, value);
    other.removeItem(key);
  }

  removeItem(key: string): void {
    this.#permanent.removeItem(key);
    this.#temporary.removeItem(key);
  }
}
