import type { Registration } from '@katinails/contracts';
import type { RegistrationEvent } from '@katinails/domain';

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
  findConflicts(
    emailNormalized: string,
    phone: string,
  ): Promise<{ emailTaken: boolean; phoneTaken: boolean }>;
  /** Usuaria que un registro a medias dejó sin perfil con ese correo, si la hay. */
  findOrphan(email: string, keyMark: string): Promise<OrphanRegistration | null>;
  /** Rol, perfil, contacto, aceptaciones y consentimientos. Un duplicado es un `ApiError`. */
  create(account: NewAccount): Promise<void>;
}

export interface Outbox {
  publish(events: RegistrationEvent[]): Promise<void>;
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
  outbox: Outbox;
  audit: AuditLog;
  /** Desde aquí la transacción escribe a nombre de esta clienta. */
  actAsClient(accountId: string): Promise<void>;
}

export interface UnitOfWork {
  /** Todo se guarda junto; si `work` falla, no se guarda nada. */
  run<T>(work: (repositories: Repositories) => Promise<T>): Promise<T>;
}
