import { chooseLocale, type Locale, LOCALES } from '@katinails/domain';

/** Lo elegido sin sesión. Con sesión no se toca: vuelve a mandar al cerrarla. */
const PHONE_KEY = 'katinails.locale';
const ACCOUNT_KEY = 'katinails.account-locale';

interface AccountEntry {
  accountId: string;
  locale: Locale;
  /** Llave de idempotencia del guardado que falta. Sobrevive a recargar la página. */
  pendingKey?: string;
}

export type SaveProblem =
  { kind: 'rate_limited'; seconds: number | undefined } | { kind: 'failed'; requestId?: string };

export type SaveResult =
  | { kind: 'saved' }
  /** La sesión ya no existe. */
  | { kind: 'signed_out' }
  /** `isFinal`: la API no lo va a terminar y el próximo envío estrena llave. */
  | { kind: 'unsaved'; isFinal: boolean; problem: SaveProblem };

interface Ports {
  /** Como función: con el almacenamiento bloqueado, el navegador falla con solo nombrarlo. */
  storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  /** Cuenta de la sesión abierta. */
  accountId: () => string | undefined;
  browserLanguage: () => string | undefined;
  isOnline: () => boolean;
  /** Cambia la pantalla. `false` si no se pudo o si después se pidió otro idioma. */
  show: (locale: Locale) => Promise<boolean>;
  /** Idioma en la base, o `undefined` si no se pudo saber. */
  read: () => Promise<Locale | undefined>;
  save: (accountId: string, locale: Locale, key: string) => Promise<SaveResult>;
  /** Termina cuando la primera vista ya no puede esperar más. */
  giveUp: () => Promise<undefined>;
  /** Los guardados van uno detrás de otro. */
  inTurn: (task: () => Promise<void>) => Promise<void>;
}

/**
 * Qué idioma se ve y dónde se guarda (RF-GEN-005, regla 3): con sesión manda la cuenta; sin ella, lo
 * elegido en el teléfono y después el navegador.
 */
export class LocalePreference {
  readonly #ports: Ports;
  readonly #listeners = new Set<() => void>();
  #problem: (SaveProblem & { id: string }) | undefined;
  /** Elecciones a mano: una lectura que empezó antes de la última ya no cuenta. */
  #choices = 0;

  constructor(ports: Ports) {
    this.#ports = ports;
  }

  /** Primera vista. Espera a la cuenta solo si no hay nada guardado de ella. */
  async start(): Promise<void> {
    const entry = this.#entry(this.#ports.accountId());
    if (entry) {
      await this.#ports.show(entry.locale);
      void this.sync();
      return;
    }
    const reading = this.#readAccount();
    if (await this.#follow(await Promise.race([reading, this.#ports.giveUp()]))) return;
    const savedLocale = this.#get(PHONE_KEY);
    const browserLanguage = this.#ports.browserLanguage();
    await this.#ports.show(chooseLocale({ savedLocale, browserLanguage }));
    void reading.then((locale) => this.#follow(locale));
  }

  /** Elección a mano. */
  async choose(locale: Locale): Promise<void> {
    this.#choices += 1;
    if (!(await this.#ports.show(locale))) return;
    const accountId = this.#ports.accountId();
    if (accountId === undefined) {
      this.#set(PHONE_KEY, locale);
      return;
    }
    const entry = this.#entry(accountId);
    const repeated = entry?.locale === locale ? entry.pendingKey : undefined;
    this.#keep({ accountId, locale, pendingKey: repeated ?? crypto.randomUUID() });
    await this.save();
  }

  /** La cuenta recién creada quedó con `sent`; si la pantalla ya está en otro, guarda ese. */
  async startAccount(sent: Locale, shown: Locale): Promise<void> {
    const accountId = this.#ports.accountId();
    if (accountId === undefined || this.#entry(accountId)) return;
    this.#keep({
      accountId,
      locale: shown,
      ...(shown === sent ? {} : { pendingKey: crypto.randomUUID() }),
    });
    await this.save();
  }

  /** Al abrir y al volver la conexión: envía lo pendiente o, si no hay, se pone al día. */
  async sync(): Promise<void> {
    if (this.#entry(this.#ports.accountId())?.pendingKey) await this.save();
    else await this.#follow(await this.#readAccount());
  }

  /** Envía lo pendiente, si hay algo. */
  save(): Promise<void> {
    return this.#ports.inTurn(async () => {
      const entry = this.#entry(this.#ports.accountId());
      // Sin conexión no hay nada que avisar: se envía sola al volver.
      if (!entry?.pendingKey || !this.#ports.isOnline()) {
        this.#setProblem(undefined);
        return;
      }
      const { accountId, locale, pendingKey } = entry;
      const result = await this.#ports.save(accountId, locale, pendingKey);
      // Mientras tanto eligió otro: su envío ya espera turno.
      if (this.#entry(accountId)?.pendingKey !== pendingKey) return;
      switch (result.kind) {
        case 'saved':
          this.#keep({ accountId, locale });
          break;
        case 'signed_out':
          this.#set(ACCOUNT_KEY, null);
          this.#set(PHONE_KEY, locale);
          break;
        case 'unsaved':
          if (result.isFinal) this.#keep({ ...entry, pendingKey: crypto.randomUUID() });
      }
      const isUnsaved = result.kind === 'unsaved' && this.#ports.isOnline();
      this.#setProblem(isUnsaved ? result.problem : undefined);
    });
  }

  /** Por qué no se guardó. `id` cambia en cada envío: el mismo error dos veces son dos avisos. */
  readonly problem = () => this.#problem;

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  #setProblem(problem: SaveProblem | undefined) {
    if (!problem && !this.#problem) return;
    this.#problem = problem && { ...problem, id: crypto.randomUUID() };
    for (const listener of this.#listeners) listener();
  }

  /** Idioma de la cuenta, o `undefined` si no se supo o si algo cambió mientras se leía. */
  async #readAccount(): Promise<Locale | undefined> {
    const accountId = this.#ports.accountId();
    if (accountId === undefined) return undefined;
    const choices = this.#choices;
    const before = this.#get(ACCOUNT_KEY);
    const locale = await this.#ports.read();
    const isCurrent =
      choices === this.#choices &&
      // También cambia desde otra pestaña.
      before === this.#get(ACCOUNT_KEY) &&
      accountId === this.#ports.accountId();
    return isCurrent ? locale : undefined;
  }

  async #follow(locale: Locale | undefined): Promise<boolean> {
    const accountId = this.#ports.accountId();
    if (!locale || accountId === undefined || !(await this.#ports.show(locale))) return false;
    this.#keep({ accountId, locale });
    return true;
  }

  #entry(accountId: string | undefined): AccountEntry | undefined {
    try {
      const entry = JSON.parse(this.#get(ACCOUNT_KEY) ?? 'null') as AccountEntry | null;
      if (!entry || entry.accountId !== accountId) return undefined;
      return LOCALES.includes(entry.locale) ? entry : undefined;
    } catch {
      return undefined;
    }
  }

  #keep(entry: AccountEntry) {
    this.#set(ACCOUNT_KEY, JSON.stringify(entry));
  }

  #get(key: string): string | null {
    try {
      return this.#ports.storage().getItem(key);
    } catch {
      return null;
    }
  }

  #set(key: string, value: string | null) {
    try {
      if (value === null) this.#ports.storage().removeItem(key);
      else this.#ports.storage().setItem(key, value);
    } catch {
      // Sin almacenamiento, el idioma dura hasta cerrar la página.
    }
  }
}
