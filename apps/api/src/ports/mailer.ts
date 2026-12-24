export interface Mail {
  to: string;
  subject: string;
  text: string;
  /** Fija por evento: un reintento no envía el correo otra vez. */
  idempotencyKey: string;
}

export interface Mailer {
  /** Falla si el servicio no aceptó el correo. */
  send(mail: Mail): Promise<void>;
}
