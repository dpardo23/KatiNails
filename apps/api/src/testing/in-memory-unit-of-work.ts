import type { RegistrationEvent } from '@katinails/domain';
import { ApiError } from '../errors.ts';
import type {
  AuditEntry,
  NewAccount,
  OrphanRegistration,
  Repositories,
  StoredRequest,
  UnitOfWork,
} from '../ports/repositories.ts';

interface KeyRow extends Omit<StoredRequest, 'isStale'> {
  command: string;
  lease: string;
  updatedAt: number;
}

interface State {
  keys: Record<string, KeyRow>;
  hits: Record<string, number>;
  accounts: NewAccount[];
  events: RegistrationEvent[];
  audit: AuditEntry[];
}

const STALE_MS = 5 * 60 * 1000;
const EMPTY: State = { keys: {}, hits: {}, accounts: [], events: [], audit: [] };

/** Base en memoria: una transacción a la vez, y se deshace entera si falla. */
export class InMemoryUnitOfWork implements UnitOfWork {
  state = structuredClone(EMPTY);
  now = Date.now();
  /** Se llama antes de cada operación: una prueba puede fallar aquí o cambiar el estado. */
  before: (operation: string) => void = () => undefined;
  /** Alta a medias que la base encontraría para un correo. */
  findOrphan: (email: string, keyMark: string) => OrphanRegistration | null = () => null;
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
    // Con dueña en los claims, la llave sin dueña ya no se ve (RLS).
    const held = (key: string, lease: string) => {
      const row = this.state.keys[key];
      const isHeld = actor === null && row?.status === 'in_progress' && row.lease === lease;
      return isHeld ? row : undefined;
    };
    const does = (operation: string) => {
      this.before(operation);
      return Promise.resolve();
    };
    const newLease = () => `lease-${String((this.leases += 1))}`;

    return {
      idempotency: {
        find: async (key) => {
          await does('find');
          const row = this.state.keys[key];
          return row && { ...row, isStale: this.now - row.updatedAt > STALE_MS };
        },
        insert: async (command, key, requestHash) => {
          await does('insert');
          if (this.state.keys[key]) return undefined;
          const lease = newLease();
          this.state.keys[key] = {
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
          const row = this.state.keys[key];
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
          const hits = this.state.hits[bucket] ?? 0;
          if (hits >= maxHits) return windowSeconds;
          this.state.hits[bucket] = hits + 1;
          return 0;
        },
      },
      accounts: {
        findConflicts: async (emailNormalized, phone) => {
          await does('findConflicts');
          const { accounts } = this.state;
          return {
            emailTaken: accounts.some((account) => account.emailNormalized === emailNormalized),
            phoneTaken: accounts.some((account) => account.form.phone === phone),
          };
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
          accounts.push(account);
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
