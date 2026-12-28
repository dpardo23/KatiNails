import type { Registration } from '@katinails/contracts';
import type { EmailVerificationEvent, Locale, SignInFailures } from '@katinails/domain';

export interface StoredRequest {
  requestHash: string;
  status: 'in_progress' | 'done' | 'failed';
  /** Hace más de 5 minutos que no cambia. En curso, quien la tenía ya no vuelve. */
  isStale: boolean;
  resourceId: string | null;
  response: { status: number; body: string } | null;
}

/** Turno sobre una llave. Si otra solicitud la retoma, `lease` cambia y este turno ya no vale. */
export interface KeyClaim {
  key: string;
  lease: string;
}

export interface IdempotencyRepository {
  /** Busca la llave y la bloquea hasta el final de la transacción. */
  find(key: string): Promise<StoredRequest | undefined>;
  /** Sin turno si otra solicitud insertó la misma llave antes. */
  insert(command: string, key: string, requestHash: string): Promise<KeyClaim | undefined>;
  /** Retoma una llave que `find` ya bloqueó y descarta su respuesta. */
  retake(key: string): Promise<KeyClaim>;
  /** Las tres devuelven `false` si el turno ya no vale. */
  saveResource(claim: KeyClaim, resourceId: string): Promise<boolean>;
  complete(claim: KeyClaim, response: { status: number; body: string }): Promise<boolean>;
  release(claim: KeyClaim): Promise<boolean>;
}

export interface UsageLimit {
  maxHits: number;
  windowSeconds: number;
}

export interface RateLimiter {
  /** Registra un intento. Devuelve 0 si pasa, o los segundos de espera. */
  consume(bucket: string, limit: UsageLimit): Promise<number>;
}

export interface Device {
  type: string;
  os: string;
  browser: string;
}

export interface NewAccount {
  accountId: string;
  form: Registration;
  emailNormalized: string;
  legalVersion: string;
  device: Device;
}

/**
 * `own`: la creó una solicitud con la misma llave. `in_progress`: otra alta de menos de 5 minutos,
 * quizá todavía viva. `abandoned`: otra alta que ya no vuelve.
 */
export type OrphanRegistration =
  { state: 'own' | 'abandoned'; id: string } | { state: 'in_progress' };

export interface AccountRepository {
  isEmailTaken(emailNormalized: string): Promise<boolean>;
  /** Usuaria que un registro a medias dejó sin perfil con ese correo, si la hay. */
  findOrphan(email: string, keyMark: string): Promise<OrphanRegistration | null>;
  /** Rol, perfil, contacto y aceptaciones. Un duplicado es un `ApiError`. */
  create(account: NewAccount): Promise<void>;
  /** Lanza si la cuenta no tiene perfil. */
  saveLocale(accountId: string, locale: Locale): Promise<void>;
  /** `false` también si la cuenta no tiene perfil. */
  isEmailVerified(accountId: string): Promise<boolean>;
}

interface EmailContact {
  email: string;
  emailVerifiedAt: Date | null;
  /** Idioma de la cuenta. */
  locale: Locale;
}

export interface StoredEmailCode {
  id: string;
  hash: Uint8Array;
  attempts: number;
  createdAt: Date;
  expiresAt: Date;
  /** Hora de la base al leerlo. */
  now: Date;
}

/** Código para verificar el correo: uno por cuenta. */
export interface EmailCodeRepository {
  /** Bloquea el contacto hasta el final: un comando a la vez por cuenta. Va antes que todo. */
  lockContact(accountId: string): Promise<EmailContact>;
  find(accountId: string): Promise<StoredEmailCode | undefined>;
  /** Reemplaza el código anterior y empieza sin intentos. Devuelve cuándo vence. */
  save(accountId: string, code: { id: string; hash: Uint8Array }): Promise<Date>;
  setAttempts(accountId: string, attempts: number): Promise<void>;
  markVerified(accountId: string): Promise<void>;
}

/** Huellas de los dos contadores de un inicio de sesión. */
export interface SignInBuckets {
  ip: string;
  email: string;
}

/** Fallos seguidos al iniciar sesión, por huella. */
export interface SignInFailureRepository {
  /**
   * Bloquea las dos huellas hasta el final de la transacción, siempre en el mismo orden y aunque no
   * tengan contador. Devuelve los contadores y la hora de la base después del bloqueo.
   */
  lock(
    buckets: SignInBuckets,
  ): Promise<{ now: Date } & Record<keyof SignInBuckets, SignInFailures | undefined>>;
  /** Sin contador, lo borra. */
  save(bucket: string, counter: SignInFailures | undefined): Promise<void>;
  /** Borra de a poco los que ya volvieron a cero. Va al final de la transacción. */
  deleteExpired(): Promise<void>;
}

export interface Outbox {
  publish(events: EmailVerificationEvent[]): Promise<void>;
}

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId: string;
  requestId: string;
  device: Device;
  details: Record<string, string>;
}

export interface AuditLog {
  record(entry: AuditEntry): Promise<void>;
}

/** Repositorios ligados a una sola transacción. */
export interface Repositories {
  idempotency: IdempotencyRepository;
  rateLimiter: RateLimiter;
  accounts: AccountRepository;
  emailCodes: EmailCodeRepository;
  signInFailures: SignInFailureRepository;
  outbox: Outbox;
  audit: AuditLog;
  /** Desde aquí la transacción escribe a nombre de esta clienta, y solo ve sus llaves. */
  actAsClient(accountId: string): Promise<void>;
}

export interface UnitOfWork {
  /** Todo se guarda junto; si `work` falla, no se guarda nada. */
  run<T>(work: (repositories: Repositories) => Promise<T>): Promise<T>;
}
