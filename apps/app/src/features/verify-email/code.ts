import { VERIFICATION_CODE_LENGTH } from '@katinails/domain';

/** Los dígitos de lo escrito o pegado: "482 913" o el mensaje entero del correo sirven igual. */
export const toCode = (text: string): string =>
  text.replace(/\D/g, '').slice(0, VERIFICATION_CODE_LENGTH);

export const isComplete = (code: string): boolean => code.length === VERIFICATION_CODE_LENGTH;
