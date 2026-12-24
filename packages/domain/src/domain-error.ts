/** Regla de negocio que no se cumple. El mensaje es solo el código: nunca lleva datos personales. */
export class DomainError extends Error {
  override readonly name = 'DomainError';
  readonly code: 'email_not_verified';

  constructor(code: DomainError['code']) {
    super(code);
    this.code = code;
  }
}
