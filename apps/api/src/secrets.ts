import { AES_GCM, createKeyDeriver, encodeParts, HMAC_SHA_256, open, seal } from './crypto.ts';

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

export interface Secrets {
  /** Huella de una solicitud. Con llave, porque el cuerpo lleva la contraseña. */
  fingerprint(command: string, body: string): Promise<string>;
  /** Marca de una llave de idempotencia, para reconocer lo que creó fuera de la base. */
  keyMark(command: string, key: string): Promise<string>;
  /** Contador de un límite: nunca guarda la IP, el correo ni la cuenta. */
  bucket(
    command: string,
    type:
      | 'ip_attempts'
      | 'ip'
      | 'ip_day'
      | 'email'
      | 'email_wait'
      | 'email_ip_day'
      | 'email_day'
      | 'user'
      | 'user_day',
    value: string,
  ): Promise<string>;
  /** Cifra un texto. `context` lo ata a su registro: con otro contexto no se abre. */
  seal(text: string, context: string): Promise<string>;
  open(sealed: string, context: string): Promise<string>;
}

/** Huellas y cifrado con llaves distintas por uso, derivadas de la llave secreta. */
export function createSecrets(secretKey: string): Secrets {
  const derive = createKeyDeriver(secretKey);
  const requestKey = derive('request-hash', HMAC_SHA_256, ['sign']);
  const markKey = derive('key-mark', HMAC_SHA_256, ['sign']);
  const bucketKey = derive('rate-limit', HMAC_SHA_256, ['sign']);
  const responseKey = derive('response', AES_GCM, ['encrypt', 'decrypt']);

  const sign = async (key: Promise<CryptoKey>, parts: string[]) =>
    toHex(new Uint8Array(await crypto.subtle.sign('HMAC', await key, encodeParts(parts))));

  return {
    fingerprint: (command, body) => sign(requestKey, [command, body]),
    keyMark: (command, key) => sign(markKey, [command, key]),
    bucket: (command, type, value) => sign(bucketKey, [command, type, value]),
    seal: async (text, context) => seal(await responseKey, text, context),
    open: async (sealed, context) => open(await responseKey, sealed, context),
  };
}
