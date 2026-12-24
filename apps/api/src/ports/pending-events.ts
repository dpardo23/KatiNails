/** Evento del outbox sin enviar, tal como está guardado. */
export interface PendingEvent {
  event: string;
  payload: Record<string, unknown>;
}

export interface PendingEvents {
  /** Valor de un solo uso, en hexadecimal. No bloquea: una llamada falsa no frena la legítima. */
  readNonce(id: number): Promise<string | undefined>;
  /** Bloquea el evento. `undefined` si ya se cerró, cambió su valor o lo tiene otra llamada. */
  take(id: number, nonce: string): Promise<PendingEvent | undefined>;
  /** Si la misma cuenta tiene un evento posterior del mismo tipo. */
  isReplaced(id: number): Promise<boolean>;
  /** Lo marca enviado, o descartado si hay motivo. Borra el valor de un uso y el código cifrado. */
  close(id: number, discardReason: string | null): Promise<void>;
}

export interface OutboxReader {
  /** Una sola transacción: si `work` falla, el evento queda como estaba. */
  run<T>(work: (events: PendingEvents) => Promise<T>): Promise<T>;
}
