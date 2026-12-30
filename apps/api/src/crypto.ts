const IV_BYTES = 12;
const encoder = new TextEncoder();

export const HMAC_SHA_256: HmacKeyGenParams = { name: 'HMAC', hash: 'SHA-256', length: 256 };
export const AES_GCM: AesKeyGenParams = { name: 'AES-GCM', length: 256 };

export const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

export const sha256Hex = async (text: string) =>
  toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))));

/** Une las partes sin ambigüedad: por eso van como lista en JSON. */
export const encodeParts = (parts: string[]) => encoder.encode(JSON.stringify(parts));

/** Deriva una llave por uso. Cambiar un `use` deja sin abrir lo ya guardado. */
export function createKeyDeriver(secretKey: string) {
  const baseKey = crypto.subtle.importKey('raw', encoder.encode(secretKey), 'HKDF', false, [
    'deriveKey',
  ]);
  return async (use: string, algorithm: HmacKeyGenParams | AesKeyGenParams, usages: KeyUsage[]) =>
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
}

/** Cifra un texto con AES-GCM. Con otro `context` no se abre. */
export async function seal(key: CryptoKey, text: string, context: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(context) },
    key,
    encoder.encode(text),
  );
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(encrypted)));
}

export async function open(key: CryptoKey, sealed: string, context: string): Promise<string> {
  const bytes = Uint8Array.from(atob(sealed), (character) => character.charCodeAt(0));
  const text = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, IV_BYTES), additionalData: encoder.encode(context) },
    key,
    bytes.subarray(IV_BYTES),
  );
  return new TextDecoder().decode(text);
}
