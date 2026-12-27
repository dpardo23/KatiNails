import { useQuery } from '@tanstack/react-query';
import { type ComponentType, lazy, Suspense, useState } from 'react';
import { accountNoticeQuery } from '../lib/account-notice.ts';

/** Se descarga solo si falta verificar. Si no carga, la app sigue sin el aviso hasta recargar. */
const VerifyEmailBar = lazy<ComponentType>(() =>
  import('../features/verify-email/VerifyEmailBar.tsx').then(
    ({ VerifyEmailBar }) => ({ default: VerifyEmailBar }),
    () => ({ default: () => null }),
  ),
);

/** Aviso fijo de correo sin verificar. Una vez que hizo falta, se queda: tiene el diálogo abierto. */
export function VerifyEmailNotice() {
  const { data: notice } = useQuery(accountNoticeQuery);
  const [isNeeded, setIsNeeded] = useState(false);
  if (notice?.kind === 'unverified_email' && !isNeeded) setIsNeeded(true);
  return isNeeded ? (
    <Suspense fallback={null}>
      <VerifyEmailBar />
    </Suspense>
  ) : null;
}
