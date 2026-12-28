import { tokenOf } from './session-role.ts';

/** En la pestaña: cerró su sesión y ya no lee la permanente, que puede ser de otra persona. */
const DETACHED_KEY = 'katinails.detached';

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

  /** Guarda la sesión de quien acaba de entrar. La de antes se borra. */
  start(key: string, value: string, keep: boolean): void {
    const [target, other] = keep
      ? [this.#permanent, this.#temporary]
      : [this.#temporary, this.#permanent];
    target.setItem(key, value);
    other.removeItem(key);
    this.#temporary.removeItem(DETACHED_KEY);
  }

  getItem(key: string): string | null {
    return this.#placeOf(key).getItem(key);
  }

  setItem(key: string, value: string): void {
    this.#placeOf(key).setItem(key, value);
  }

  /** Borra la sesión de ese token. Si ya hay otra, la deja. */
  forget(key: string, accessToken: string): void {
    if (tokenOf(this.getItem(key)) === accessToken) this.removeItem(key);
  }

  /** Borra solo donde se lee: la que otra pestaña guardó sigue, y esta no la toma. */
  removeItem(key: string): void {
    const place = this.#placeOf(key);
    if (place.getItem(key) === null) return;
    place.removeItem(key);
    this.#temporary.setItem(DETACHED_KEY, 'yes');
  }

  /** La pestaña cerró su sesión: lo que pase en las demás no la cambia. */
  isDetached(): boolean {
    return this.#temporary.getItem(DETACHED_KEY) !== null;
  }

  /** De dónde se lee, y donde queda la renovación: primero la pestaña. */
  #placeOf(key: string): WebStorage {
    const isPermanent =
      this.#temporary.getItem(key) === null &&
      this.#permanent.getItem(key) !== null &&
      !this.isDetached();
    return isPermanent ? this.#permanent : this.#temporary;
  }
}
