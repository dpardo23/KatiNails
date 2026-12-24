import { VERIFICATION_CODE_LENGTH } from '@katinails/domain';
import { AES_GCM, createKeyDeriver, encodeParts, HMAC_SHA_256, open, seal } from './crypto.ts';

const CODE_COUNT = 10 ** VERIFICATION_CODE_LENGTH;
// Desde aquí un número se descarta: el resto favorecería a los primeros códigos.
const RANDOM_LIMIT = 2 ** 32 - (2 ** 32 % CODE_COUNT);

/** Uso del código. Entra en su huella y en su cifrado: el de un uso no sirve para otro. */
type EmailCodeKind = 'email_verification';

export const EMAIL_VERIFICATION_REQUESTED = 'email_verification_requested';

/** Datos del evento `email_verification_requested` en el outbox. */
export interface EmailVerificationPayload {
  accountId: string;
  email: string;
  locale: string;
  /** Id de la fila del código. */
  codeId: string;
  /** Código cifrado. Se borra al cerrar el evento. */
  sealedCode: string;
  /** Fecha ISO. */
  expiresAt: string;
}

export interface EmailCodes {
  generate(): string;
  /** 32 bytes. `id` es el de la fila del código. */
  hash(kind: EmailCodeKind, id: string, code: string): Promise<Uint8Array>;
  /** Compara en tiempo constante. */
  matches(kind: EmailCodeKind, id: string, code: string, hash: Uint8Array): Promise<boolean>;
  seal(kind: EmailCodeKind, id: string, code: string): Promise<string>;
  /** Falla si el cifrado es de otra fila, de otro uso o de otra llave. */
  open(kind: EmailCodeKind, id: string, sealed: string): Promise<string>;
}

/** Códigos por correo (ADR-0074), con llaves propias derivadas de la llave secreta. */
export function createEmailCodes(secretKey: string): EmailCodes {
  const derive = createKeyDeriver(secretKey);
  const hashKey = derive('email-code-hash', HMAC_SHA_256, ['sign', 'verify']);
  const sealKey = derive('email-code-seal', AES_GCM, ['encrypt', 'decrypt']);
  const context = (kind: EmailCodeKind, id: string) => JSON.stringify([kind, id]);

  return {
    generate() {
      const random = new Uint32Array(1);
      let value: number;
      do [value = RANDOM_LIMIT] = crypto.getRandomValues(random);
      while (value >= RANDOM_LIMIT);
      return String(value % CODE_COUNT).padStart(VERIFICATION_CODE_LENGTH, '0');
    },
    hash: async (kind, id, code) =>
      new Uint8Array(
        await crypto.subtle.sign('HMAC', await hashKey, encodeParts([kind, id, code])),
      ),
    matches: async (kind, id, code, hash) =>
      crypto.subtle.verify(
        'HMAC',
        await hashKey,
        new Uint8Array(hash),
        encodeParts([kind, id, code]),
      ),
    seal: async (kind, id, code) => seal(await sealKey, code, context(kind, id)),
    open: async (kind, id, sealed) => open(await sealKey, sealed, context(kind, id)),
  };
}
