interface PhoneCountry {
  /** Código ISO 3166-1 del país. */
  code: string;
  dialCode: `+${string}`;
  /** Número nacional de ejemplo, separado para leerlo mejor. */
  example: string;
  /** Número E.164 completo de un celular. */
  pattern: RegExp;
}

/** Países que acepta el selector del celular, en su orden. Ningún prefijo es el comienzo de otro. */
export const PHONE_COUNTRIES = [
  { code: 'BO', dialCode: '+591', example: '71234567', pattern: /^\+591[67]\d{7}$/ },
  { code: 'AR', dialCode: '+54', example: '9 11 2345 6789', pattern: /^\+549\d{10}$/ },
  { code: 'BR', dialCode: '+55', example: '11 91234 5678', pattern: /^\+55\d{2}9\d{8}$/ },
  { code: 'CL', dialCode: '+56', example: '9 1234 5678', pattern: /^\+569\d{8}$/ },
  { code: 'PE', dialCode: '+51', example: '912 345 678', pattern: /^\+519\d{8}$/ },
  { code: 'PY', dialCode: '+595', example: '981 234 567', pattern: /^\+5959\d{8}$/ },
  { code: 'UY', dialCode: '+598', example: '91 234 567', pattern: /^\+5989\d{7}$/ },
  { code: 'CO', dialCode: '+57', example: '301 234 5678', pattern: /^\+573\d{9}$/ },
  { code: 'EC', dialCode: '+593', example: '99 123 4567', pattern: /^\+5939\d{8}$/ },
  { code: 'MX', dialCode: '+52', example: '55 1234 5678', pattern: /^\+52\d{10}$/ },
  { code: 'US', dialCode: '+1', example: '202 555 0123', pattern: /^\+1[2-9]\d{2}[2-9]\d{6}$/ },
  { code: 'ES', dialCode: '+34', example: '612 345 678', pattern: /^\+34[67]\d{8}$/ },
] as const satisfies readonly PhoneCountry[];

export type PhoneCountryCode = (typeof PHONE_COUNTRIES)[number]['code'];

/** Dice si es un celular en formato E.164 de alguno de los países aceptados. */
export function isValidPhone(e164: string): boolean {
  return PHONE_COUNTRIES.some(({ pattern }) => pattern.test(e164));
}

/**
 * Une el prefijo del país y el número escrito, que puede traer ese mismo prefijo.
 * Solo quita separadores: una letra queda y no valida.
 */
export function toE164(countryCode: PhoneCountryCode, nationalNumber: string): string {
  const dialCode = PHONE_COUNTRIES.find(({ code }) => code === countryCode)?.dialCode ?? '';
  const written = nationalNumber.replace(/[\s().-]/g, '');
  // El prefijo solo no cuenta: daría lo mismo que un campo vacío.
  const hasDialCode = written.startsWith(dialCode) && written !== dialCode;
  return hasDialCode ? written : `${dialCode}${written}`;
}

/** Número sin el prefijo del país. Si el prefijo no es conocido, lo devuelve igual. */
export function nationalNumber(e164: string): string {
  const country = PHONE_COUNTRIES.find(({ dialCode }) => e164.startsWith(dialCode));
  return country ? e164.slice(country.dialCode.length) : e164;
}
