/** Evento del outbox sin enviar, tal como está guardado. */
export interface PendingEvent {
  event: string;
  payload: Record<string, unknown>;
  /** Valor de un solo uso, en hexadecimal. */
  nonce: string;
}

export interface PendingEvents {
  /** Bloquea el evento. `undefined` si no existe, ya se cerró o lo tiene otra llamada. */
  take(id: number): Promise<PendingEvent | undefined>;
  /** Lo marca enviado, o descartado si hay motivo. Borra el valor de un uso y el código cifrado. */
  close(id: number, discardReason: string | null): Promise<void>;
}

export interface OutboxReader {
  /** Una sola transacción: si `work` falla, el evento queda como estaba. */
  run<T>(work: (events: PendingEvents) => Promise<T>): Promise<T>;
}
