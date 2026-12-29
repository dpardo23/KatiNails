import { useRouter } from '@tanstack/react-router';
import { type ComponentType, lazy, Suspense, useEffect, useSyncExternalStore } from 'react';
import type { SessionExpiredDialogProps } from '../features/login/SessionExpiredDialog.tsx';
import {
  giveUpSignIn,
  isAskingToSignIn,
  resumeAfterSignIn,
  subscribeToExpiry,
} from '../lib/expired-session.ts';
import { parseReturnTo } from '../lib/return-to.ts';
import { hasStoredSession } from '../lib/session-key.ts';
import { startAttempt } from '../lib/sign-in-attempt.ts';
import { rememberDeparture } from '../lib/tab-account.ts';

/** Si el diálogo no se pudo descargar, se entra desde "/login". */
function GoToLogin({ onLeft }: SessionExpiredDialogProps) {
  useEffect(onLeft, [onLeft]);
  return null;
}

const SessionExpiredDialog = lazy<ComponentType<SessionExpiredDialogProps>>(() =>
  import('../features/login/screens.ts').then(
    ({ SessionExpiredDialog }) => ({ default: SessionExpiredDialog }),
    () => ({ default: GoToLogin }),
  ),
);

/** Diálogo de sesión vencida, sobre cualquier pantalla. Lo abre `signInAgain`. */
export function SessionExpired() {
  const isOpen = useSyncExternalStore(subscribeToExpiry, isAskingToSignIn);
  const router = useRouter();
  if (!isOpen) return null;

  function resume() {
    resumeAfterSignIn();
    // Con "Atrás" pudo quedar "/login" debajo: con la sesión abierta, sigue a su destino.
    void router.invalidate();
  }

  function enter() {
    if (hasStoredSession()) {
      resume();
      return;
    }
    // La cuenta no tiene rol y su sesión ya está cerrada: el inicio lo explica.
    giveUpSignIn();
    router.history.replace('/');
  }

  function leave() {
    // Un inicio de sesión que seguía en curso ya no cuenta.
    startAttempt();
    // Se cerró justo después de guardarse la sesión: ya entró.
    if (hasStoredSession()) {
      resume();
      return;
    }
    giveUpSignIn();
    rememberDeparture('expired');
    const { href, search } = router.latestLocation;
    // A la pantalla del código no se vuelve: vale la página que ella ya traía.
    const { returnTo = href } = search as { returnTo?: string };
    // Reemplaza la entrada: "Atrás" no vuelve a una pantalla sin sesión.
    void router.navigate({
      to: '/login',
      search: { returnTo: parseReturnTo(returnTo) },
      replace: true,
    });
  }

  return (
    <Suspense fallback={null}>
      <SessionExpiredDialog onEntered={enter} onLeft={leave} />
    </Suspense>
  );
}
