import { tokenOf } from './session-role.ts';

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
  }

  getItem(key: string): string | null {
    return this.#placeOf(key).getItem(key);
  }

  setItem(key: string, value: string): void {
    this.#placeOf(key).setItem(key, value);
  }

  /** Borra la sesión de ese token, solo de donde se lee. Si ya hay otra, la deja. */
  forget(key: string, accessToken: string): void {
    const place = this.#placeOf(key);
    if (tokenOf(place.getItem(key)) === accessToken) place.removeItem(key);
  }

  removeItem(key: string): void {
    this.#permanent.removeItem(key);
    this.#temporary.removeItem(key);
  }

  /** De dónde se lee, y donde queda la renovación: primero la pestaña. */
  #placeOf(key: string): WebStorage {
    const isPermanent =
      this.#temporary.getItem(key) === null && this.#permanent.getItem(key) !== null;
    return isPermanent ? this.#permanent : this.#temporary;
  }
}
