import { useLayoutEffect, useRef } from 'react';
import { OfflineBanner } from '../../components/OfflineBanner.tsx';
import { useVerification } from './use-verification.ts';
import { TITLE_ID, VerificationForm } from './VerificationForm.tsx';

interface Props {
  /** Se cerró sin verificar. */
  onClose: () => void;
  /** Se cerró con el correo verificado: lo que se estaba haciendo puede seguir. */
  onVerified: () => void;
}

/** Pide el código sobre la pantalla actual. Se abre al dibujarlo; quien lo usa lo quita al cerrar. */
export function VerifyEmailDialog({ onClose, onVerified }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const verification = useVerification(() => dialog.current?.close());

  useLayoutEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={TITLE_ID}
      onClose={verification.isVerified ? onVerified : onClose}
      className="sheet"
    >
      {/* El de la página queda debajo del diálogo. */}
      <OfflineBanner />
      <VerificationForm
        verification={verification}
        heading="h2"
        onLeave={() => dialog.current?.close()}
      />
    </dialog>
  );
}
