import type { Registration } from '@katinails/contracts';
import type {
  AgeDeclaration,
  EmailVerificationEvent,
  LegalVersion,
  Locale,
  PasswordResetEvent,
  Role,
  SignInFailures,
} from '@katinails/domain';
import type { EmailCodeKind } from '../email-codes.ts';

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
  form: Pick<Registration, 'firstNames' | 'lastNames' | 'email' | 'ageDeclaration' | 'locale'> & {
    /** Celular en formato E.164. */
    phone?: string | undefined;
  };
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

/** Lo que recuperar la contraseña necesita de una cuenta. Nunca sale de la API. */
export interface ResetAccount {
  id: string;
  role: Role;
  locale: Locale;
  firstNames: string;
  lastNames: string;
  /** Celular en formato E.164. */
  phone: string | null;
}

/**
 * Lo que la base encontró para una cuenta de Google. `linked`: su cuenta, ya vinculada. `restarted`:
 * acaba de borrar una sin verificar, e `id` es el anterior. `claimed`: ya se había reiniciado y falta
 * el paso de primera vez; `id` es null si Auth todavía no creó la nueva.
 */
export type LinkedAccount = {
  /** El correo de la cuenta, que puede no ser el de Google. */
  email: string;
  hasProfile: boolean;
} & ({ state: 'linked' | 'restarted'; id: string } | { state: 'claimed'; id: string | null });

/** Lo que hace falta para que una cuenta acepte una versión nueva. */
export interface LegalStatus {
  /** La versión vigente de cada documento. */
  current: LegalVersion[];
  /** Idioma del perfil. */
  locale: Locale;
  /** La de su última aceptación. */
  ageDeclaration: AgeDeclaration;
}

export interface LegalAcceptance {
  accountId: string;
  documents: LegalVersion[];
  locale: Locale;
  ageDeclaration: AgeDeclaration;
  device: Device;
}

export interface AccountRepository {
  isEmailTaken(emailNormalized: string): Promise<boolean>;
  /** Solo cuenta el de otra clienta. */
  isPhoneTaken(phone: string): Promise<boolean>;
  hasProfile(accountId: string): Promise<boolean>;
  /** Correo de la cuenta de Google de la sesión. `null` si no entró con Google. */
  findGoogleEmail(): Promise<string | null>;
  /** Usuaria que un registro a medias dejó sin perfil con ese correo, si la hay. */
  findOrphan(email: string, keyMark: string): Promise<OrphanRegistration | null>;
  /** Rol, perfil, contacto y aceptaciones. Un duplicado es un `ApiError`. */
  create(account: NewAccount): Promise<void>;
  /** Como `create`, para una usuaria que ya tiene su rol. */
  createProfile(account: NewAccount): Promise<void>;
  /** Lanza `forbidden` si la cuenta no tiene perfil. */
  saveLocale(accountId: string, locale: Locale): Promise<void>;
  /** Nada si la cuenta no tiene perfil o nunca aceptó los documentos. */
  findLegalStatus(accountId: string): Promise<LegalStatus | undefined>;
  /** Una fila por documento. La versión que ya estaba aceptada queda como estaba. */
  acceptLegal(acceptance: LegalAcceptance): Promise<void>;
  /** `false` también si la cuenta no tiene perfil. */
  isEmailVerified(accountId: string): Promise<boolean>;
  /** Cuenta activa con ese correo, de una clienta o del personal. */
  findForReset(email: string): Promise<ResetAccount | undefined>;
  /**
   * Vincula una cuenta de Google verificada y permite que Auth abra su sesión durante un minuto. Sin
   * cuenta con ese correo, el permiso es para crearla. `blocked` e `in_progress` anulan el permiso
   * anterior: hay que confirmar la transacción. Una cuenta reiniciada responde `claimed` hasta que
   * tiene perfil.
   */
  linkGoogle(google: {
    sub: string;
    email: string;
    emailNormalized: string;
  }): Promise<LinkedAccount | { state: 'blocked' | 'in_progress' } | undefined>;
  /** La sesión de Google ya se entrega: el permiso pasa a su cuenta. */
  finishGoogle(sub: string): Promise<void>;
}

interface EmailContact {
  email: string;
  emailVerifiedAt: Date | null;
  /** Idioma de la cuenta. */
  locale: Locale;
}

/** Intentos de un código vigente. */
export interface CodeAttempts {
  attempts: number;
  expiresAt: Date;
  /** Hora de la base al leerlos. */
  now: Date;
}

export interface StoredEmailCode extends CodeAttempts {
  id: string;
  hash: Uint8Array;
  createdAt: Date;
}

/** Códigos por correo: uno por cuenta y tipo. */
export interface EmailCodeRepository {
  /** Solo para verificar el correo. Bloquea el contacto hasta el final: un comando a la vez por cuenta. Va antes que todo. */
  lockContact(accountId: string): Promise<EmailContact>;
  find(accountId: string, kind: EmailCodeKind): Promise<StoredEmailCode | undefined>;
  /** Bloquea el código hasta el final de la transacción y lo lee. */
  lock(accountId: string, kind: EmailCodeKind): Promise<StoredEmailCode | undefined>;
  /** Reemplaza el código anterior y empieza sin intentos. Devuelve cuándo vence. */
  save(
    accountId: string,
    kind: EmailCodeKind,
    code: { id: string; hash: Uint8Array },
  ): Promise<Date>;
  setAttempts(accountId: string, kind: EmailCodeKind, attempts: number): Promise<void>;
  /** Lo deja vencido desde ahora. */
  expire(accountId: string, kind: EmailCodeKind): Promise<void>;
  /** Solo para verificar el correo. */
  markVerified(accountId: string): Promise<void>;
}

/** Intentos de un correo sin cuenta, por huella: se cuentan igual que los de un código. */
export interface ResetDecoyRepository {
  /** Bloquea la fila hasta el final de la transacción y la lee. */
  lock(bucket: string): Promise<CodeAttempts | undefined>;
  /** Empieza sin intentos y vence como un código nuevo. */
  restart(bucket: string): Promise<void>;
  setAttempts(bucket: string, attempts: number): Promise<void>;
  /** Borra de a poco los vencidos. Va al final de la transacción. */
  deleteExpired(): Promise<void>;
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
  publish(events: (EmailVerificationEvent | PasswordResetEvent)[]): Promise<void>;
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
  resetDecoys: ResetDecoyRepository;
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
