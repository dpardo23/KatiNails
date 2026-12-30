import type { Session } from '@katinails/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { localePreference } from '../i18n/index.ts';
import { type AccountNotice, setAccountNotice } from './account-notice.ts';
import { atMost } from './at-most.ts';

/** Lo más que se espera el idioma de la cuenta antes de cambiar de pantalla (ms). */
const LOCALE_LIMIT = 1500;

interface Entry {
  session: Session;
  keepSession: boolean;
  isLatest: () => boolean;
  /** Lo que la persona tiene que saber de su cuenta al llegar. */
  notice: AccountNotice | null;
  /** Código para soporte si la cuenta no tiene rol. */
  code: string;
  onEntered: () => void;
}

/** Con la sesión que dio la API: la abre, pone el idioma y el aviso de la cuenta, y sigue. */
export function useEnterAccount() {
  const queryClient = useQueryClient();
  return async ({
    session,
    keepSession,
    isLatest,
    notice,
    code,
    onEntered,
  }: Entry): Promise<'entered' | 'superseded' | 'unreachable' | 'failed'> => {
    const { openSession } = await import('./session.ts');
    const result = await openSession(session, keepSession, isLatest);
    if (result !== 'opened' && result !== 'role_missing') return result;
    if (result === 'opened') await atMost(LOCALE_LIMIT, localePreference.openAccount());
    if (!isLatest()) return 'superseded';
    await setAccountNotice(
      queryClient,
      result === 'opened' ? notice : { kind: 'role_missing', code },
    );
    if (isLatest()) onEntered();
    return 'entered';
  };
}
