import { resendWait } from './resend-wait.ts';
import { useSecondsLeft } from './use-seconds-left.ts';

/** Segundos que faltan para pedir otro código. */
export const useResendWait = (kind?: Parameters<typeof resendWait>[0]): number =>
  useSecondsLeft(() => resendWait(kind));
