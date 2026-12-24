import type { ApiError } from '@katinails/contracts';
import { isFinalRejection } from '../../lib/api.ts';

/**
 * Llave de idempotencia de cada envío. El mismo cuerpo después de una falla repite la llave, así la
 * API no cuenta dos veces; otro cuerpo o una respuesta definitiva estrena llave.
 */
export class CommandKeys {
  #pending: { body: string; key: string } | undefined;

  keyFor(body: string): string {
    if (this.#pending?.body !== body) this.#pending = { body, key: crypto.randomUUID() };
    return this.#pending.key;
  }

  settle(outcome: { kind: string; error?: ApiError }): void {
    if (outcome.kind === 'done' || isFinalRejection(outcome)) this.forget();
  }

  /** El próximo envío es otro pedido, aunque el cuerpo sea igual. */
  forget(): void {
    this.#pending = undefined;
  }
}
