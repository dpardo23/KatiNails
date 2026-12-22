const IV_BYTES = 12;
const encoder = new TextEncoder();

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

export interface Secrets {
  /** Huella de una solicitud. Con llave, porque el cuerpo lleva la contraseña. */
  fingerprint(command: string, body: string): Promise<string>;
  /** Marca de una llave de idempotencia, para reconocer lo que creó fuera de la base. */
  keyMark(command: string, key: string): Promise<string>;
  /** Contador de un límite: nunca guarda la IP ni el correo. */
  bucket(command: string, type: 'ip_attempts' | 'ip' | 'email', value: string): Promise<string>;
  /** Cifra un texto. `context` lo ata a su registro: con otro contexto no se abre. */
  seal(text: string, context: string): Promise<string>;
  open(sealed: string, context: string): Promise<string>;
}

/** Huellas y cifrado con llaves distintas por uso, derivadas de la llave secreta. */
export function createSecrets(secretKey: string): Secrets {
  const baseKey = crypto.subtle.importKey('raw', encoder.encode(secretKey), 'HKDF', false, [
    'deriveKey',
  ]);

  const derive = async (
    use: string,
    algorithm: HmacKeyGenParams | AesKeyGenParams,
    usages: KeyUsage[],
  ) =>
    crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new Uint8Array(),
        info: encoder.encode(`katinails/api/${use}/v1`),
      },
      await baseKey,
      algorithm,
      false,
      usages,
    );

  const hmac: HmacKeyGenParams = { name: 'HMAC', hash: 'SHA-256', length: 256 };
  const requestKey = derive('request-hash', hmac, ['sign']);
  const markKey = derive('key-mark', hmac, ['sign']);
  const bucketKey = derive('rate-limit', hmac, ['sign']);
  const responseKey = derive('response', { name: 'AES-GCM', length: 256 }, ['encrypt', 'decrypt']);

  // La lista en JSON separa las partes sin ambigüedad.
  const sign = async (key: Promise<CryptoKey>, parts: string[]) => {
    const data = encoder.encode(JSON.stringify(parts));
    return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', await key, data)));
  };

  return {
    fingerprint: (command, body) => sign(requestKey, [command, body]),
    keyMark: (command, key) => sign(markKey, [command, key]),
    bucket: (command, type, value) => sign(bucketKey, [command, type, value]),

    async seal(text, context) {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const encrypted = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: encoder.encode(context) },
        await responseKey,
        encoder.encode(text),
      );
      return btoa(String.fromCharCode(...iv, ...new Uint8Array(encrypted)));
    },

    async open(sealed, context) {
      const bytes = Uint8Array.from(atob(sealed), (character) => character.charCodeAt(0));
      const text = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: bytes.subarray(0, IV_BYTES),
          additionalData: encoder.encode(context),
        },
        await responseKey,
        bytes.subarray(IV_BYTES),
      );
      return new TextDecoder().decode(text);
    },
  };
}
