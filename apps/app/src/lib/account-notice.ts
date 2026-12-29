import { type QueryClient, queryOptions } from '@tanstack/react-query';
import { hasStoredSession } from './session-key.ts';

export type AccountNotice =
  | { kind: 'unverified_email'; email: string }
  /** La sesión llegó sin rol y ya está cerrada. */
  | { kind: 'role_missing'; code: string }
  /** Recién cambió su contraseña con un código: falta que entre. */
  | { kind: 'password_changed' }
  /** Entró con Google a una cuenta que estaba sin verificar: su contraseña anterior ya no sirve. */
  | { kind: 'account_claimed' };

/** Aviso sobre la cuenta. Es uno solo: cerrar la sesión reemplaza el correo por verificar. */
export const accountNoticeQuery = queryOptions({
  queryKey: ['account-notice'],
  // Ya no hay sesión: volver a leerla borraría el aviso mientras la persona escribe a soporte.
  staleTime: ({ state }) => (state.data?.kind === 'role_missing' ? Infinity : 5 * 60_000),
  queryFn: async (): Promise<AccountNotice | null> => {
    if (!hasStoredSession()) return null;
    const { readAccountNotice } = await import('./session.ts');
    return readAccountNotice();
  },
});

/** Cambia el aviso. Una consulta que siga en curso lo pisaría con lo de antes: se cancela. */
export async function setAccountNotice(queryClient: QueryClient, notice: AccountNotice | null) {
  await queryClient.cancelQueries({ queryKey: accountNoticeQuery.queryKey });
  queryClient.setQueryData(accountNoticeQuery.queryKey, notice);
}
