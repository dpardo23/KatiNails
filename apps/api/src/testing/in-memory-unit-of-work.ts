import {
  type EmailVerificationEvent,
  type PasswordResetEvent,
  SIGN_IN_FAILURES_RESET_HOURS,
  type SignInFailures,
} from '@katinails/domain';
import type { EmailCodeKind } from '../email-codes.ts';
import { ApiError } from '../errors.ts';
import type {
  AuditEntry,
  OrphanRegistration,
  Repositories,
  ResetAccount,
  StoredEmailCode,
  StoredRequest,
  UnitOfWork,
} from '../ports/repositories.ts';
import { inMemoryGoogle, type LinkGoogle } from './in-memory-google.ts';
import { addAccount, INITIAL_LEGAL, inMemoryLegal, type LegalState } from './in-memory-legal.ts';
import { type Decoys, inMemoryResetDecoys } from './in-memory-reset-decoys.ts';

interface KeyRow extends Omit<StoredRequest, 'isStale'> {
  command: string;
  lease: string;
  updatedAt: number;
}

interface State extends LegalState {
  keys: Record<string, KeyRow>;
  /** Hora de cada intento, del más antiguo al más nuevo. */
  hits: Record<string, number[]>;
  /** Códigos para verificar el correo, y para recuperar la contraseña. */
  codes: Record<string, Omit<StoredEmailCode, 'now'>>;
  resetCodes: Record<string, Omit<StoredEmailCode, 'now'>>;
  resetDecoys: Decoys;
  verified: Record<string, Date>;
  signInFailures: Record<string, SignInFailures>;
  events: (EmailVerificationEvent | PasswordResetEvent)[];
  audit: AuditEntry[];
  googleSteps: string[];
}

const STALE_MS = 5 * 60 * 1000;
const CODE_LIFETIME_MS = 10 * 60 * 1000;
const EMPTY: State = {
  keys: {},
  hits: {},
  ...INITIAL_LEGAL,
  codes: {},
  resetCodes: {},
  resetDecoys: {},
  verified: {},
  signInFailures: {},
  events: [],
  audit: [],
  googleSteps: [],
};

/** Base en memoria: una transacción a la vez, y se deshace entera si falla. */
export class InMemoryUnitOfWork implements UnitOfWork {
  state = structuredClone(EMPTY);
  now = Date.now();
  /** Se llama antes de cada operación: una prueba puede fallar aquí o cambiar el estado. */
  before: (operation: string) => void = () => undefined;
  /** Alta a medias que la base encontraría para un correo. */
  findOrphan: (email: string, keyMark: string) => OrphanRegistration | null = () => null;
  /** Lo que la base respondería al vincular una cuenta de Google. */
  linkGoogle: LinkGoogle = () => undefined;
  /** Rol y celular de las cuentas, si no son los de una clienta recién registrada. */
  details: Partial<Pick<ResetAccount, 'role' | 'phone'>> = {};
  private leases = 0;
  private queue: Promise<unknown> = Promise.resolve();

  run<T>(work: (repositories: Repositories) => Promise<T>): Promise<T> {
    const result = this.queue.then(async () => {
      const saved = structuredClone(this.state);
      try {
        return await work(this.repositories());
      } catch (error) {
        this.state = saved;
        throw error;
      }
    });
    this.queue = result.catch(() => undefined);
    return result;
  }

  private repositories(): Repositories {
    let actor: string | null = null;
    // Cada llave es de quien está en los claims: las demás no se ven (RLS).
    const own = (key: string) => (actor === null ? key : `${actor}:${key}`);
    const held = (key: string, lease: string) => {
      const row = this.state.keys[own(key)];
      const isHeld = row?.status === 'in_progress' && row.lease === lease;
      return isHeld ? row : undefined;
    };
    const does = (operation: string) => {
      this.before(operation);
      return Promise.resolve();
    };
    // Verificar el correo es de la clienta de los claims; recuperar la contraseña corre sin ellos.
    const codesOf = (kind: EmailCodeKind, accountId: string) => {
      const isAllowed = kind === 'password_reset' ? actor === null : actor === accountId;
      if (!isAllowed) throw new Error('row-level security');
      return kind === 'password_reset' ? this.state.resetCodes : this.state.codes;
    };
    const withoutClaims = () => {
      if (actor !== null) throw new Error('row-level security');
      return this.state;
    };
    const now = () => new Date(this.now);
    const findCode = (accountId: string, kind: EmailCodeKind) => {
      const code = codesOf(kind, accountId)[accountId];
      return code && { ...code, now: now() };
    };
    const newLease = () => `lease-${String((this.leases += 1))}`;

    return {
      idempotency: {
        find: async (key) => {
          await does('find');
          const row = this.state.keys[own(key)];
          return row && { ...row, isStale: this.now - row.updatedAt > STALE_MS };
        },
        insert: async (command, key, requestHash) => {
          await does('insert');
          if (this.state.keys[own(key)]) return undefined;
          const lease = newLease();
          this.state.keys[own(key)] = {
            command,
            requestHash,
            status: 'in_progress',
            resourceId: null,
            response: null,
            lease,
            updatedAt: this.now,
          };
          return { key, lease };
        },
        retake: async (key) => {
          await does('retake');
          const row = this.state.keys[own(key)];
          if (!row) throw new Error('no key');
          Object.assign(row, {
            status: 'in_progress',
            response: null,
            lease: newLease(),
            updatedAt: this.now,
          });
          return { key, lease: row.lease };
        },
        saveResource: async ({ key, lease }, resourceId) => {
          await does('saveResource');
          const row = held(key, lease);
          if (row) row.resourceId = resourceId;
          return row !== undefined;
        },
        complete: async ({ key, lease }, response) => {
          await does('complete');
          const row = held(key, lease);
          if (row) Object.assign(row, { status: 'done', response, updatedAt: this.now });
          return row !== undefined;
        },
        release: async ({ key, lease }) => {
          await does('release');
          const row = held(key, lease);
          if (row) row.status = 'failed';
          return row !== undefined;
        },
      },
      rateLimiter: {
        consume: async (bucket, { maxHits, windowSeconds }) => {
          await does('consume');
          const windowMs = windowSeconds * 1000;
          // Como la función de la base: borra del contador lo que salió de esta ventana.
          const hits = (this.state.hits[bucket] ?? []).filter((at) => at > this.now - windowMs);
          this.state.hits[bucket] = hits;
          const freeing = hits.at(-maxHits);
          if (freeing !== undefined) return Math.ceil((freeing + windowMs - this.now) / 1000);
          hits.push(this.now);
          return 0;
        },
      },
      accounts: {
        isEmailTaken: async (emailNormalized) => {
          await does('isEmailTaken');
          return this.state.accounts.some((account) => account.emailNormalized === emailNormalized);
        },
        findOrphan: async (email, keyMark) => {
          await does('findOrphan');
          return this.findOrphan(email, keyMark);
        },
        create: async (account) => {
          await does('create');
          if (actor !== account.accountId) throw new Error('row-level security');
          const { accounts } = this.state;
          if (accounts.some((other) => other.emailNormalized === account.emailNormalized)) {
            throw new ApiError('email_taken');
          }
          addAccount(this.state, account);
        },
        saveLocale: async (accountId, locale) => {
          await does('saveLocale');
          const account = this.state.accounts.find((other) => other.accountId === accountId);
          if (!account || actor !== accountId) throw new Error('row-level security');
          account.form.locale = locale;
        },
        isEmailVerified: async (accountId) => {
          await does('isEmailVerified');
          if (actor !== accountId) throw new Error('row-level security');
          return this.state.verified[accountId] !== undefined;
        },
        findForReset: async (email) => {
          await does('findForReset');
          const account = this.state.accounts.find(({ form }) => form.email === email);
          if (!account) return undefined;
          const { firstNames, lastNames, locale } = account.form;
          const id = account.accountId;
          return {
            id,
            role: 'client',
            phone: null,
            firstNames,
            lastNames,
            locale,
            ...this.details,
          };
        },
        ...inMemoryLegal(this.state, () => actor, does),
        ...inMemoryGoogle(this.state.googleSteps, this.linkGoogle, does),
      },
      emailCodes: {
        lockContact: async (accountId) => {
          await does('lockContact');
          const account = this.state.accounts.find((other) => other.accountId === accountId);
          if (!account || actor !== accountId) throw new Error('row-level security');
          const { email, locale } = account.form;
          return { email, locale, emailVerifiedAt: this.state.verified[accountId] ?? null };
        },
        find: async (accountId, kind) => {
          await does('findCode');
          return findCode(accountId, kind);
        },
        lock: async (accountId, kind) => {
          await does('lockCode');
          return findCode(accountId, kind);
        },
        save: async (accountId, kind, code) => {
          await does('saveCode');
          const expiresAt = new Date(this.now + CODE_LIFETIME_MS);
          const createdAt = new Date(this.now);
          codesOf(kind, accountId)[accountId] = { ...code, attempts: 0, createdAt, expiresAt };
          return expiresAt;
        },
        setAttempts: async (accountId, kind, attempts) => {
          await does('setAttempts');
          const code = codesOf(kind, accountId)[accountId];
          if (code) code.attempts = attempts;
        },
        expire: async (accountId, kind) => {
          await does('expireCode');
          const code = codesOf(kind, accountId)[accountId];
          if (code) code.expiresAt = now();
        },
        markVerified: async (accountId) => {
          await does('markVerified');
          this.state.verified[accountId] = new Date(this.now);
        },
      },
      resetDecoys: inMemoryResetDecoys(withoutClaims, now, does),
      signInFailures: {
        lock: async ({ ip, email }) => {
          await does('lockFailures');
          const { [ip]: ipFailures, [email]: emailFailures } = this.state.signInFailures;
          return { now: new Date(this.now), ip: ipFailures, email: emailFailures };
        },
        save: async (bucket, counter) => {
          await does('saveFailures');
          const others = Object.entries(this.state.signInFailures).filter(
            ([key]) => key !== bucket,
          );
          this.state.signInFailures = Object.fromEntries(
            counter ? [...others, [bucket, counter]] : others,
          );
        },
        deleteExpired: async () => {
          await does('deleteExpired');
          const resetAt = this.now - SIGN_IN_FAILURES_RESET_HOURS * 60 * 60 * 1000;
          const active = Object.entries(this.state.signInFailures).filter(
            ([, { lastFailedAt }]) => lastFailedAt.getTime() > resetAt,
          );
          this.state.signInFailures = Object.fromEntries(active);
        },
      },
      outbox: {
        publish: async (events) => {
          await does('publish');
          this.state.events.push(...events);
        },
      },
      audit: {
        record: async (entry) => {
          await does('record');
          this.state.audit.push(entry);
        },
      },
      actAsClient: async (accountId) => {
        await does('actAsClient');
        actor = accountId;
      },
    };
  }
}
