import { useQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BrandLayout } from '../../components/BrandLayout.tsx';
import { accountNoticeQuery } from '../../lib/account-notice.ts';
import { useVerification } from './use-verification.ts';
import { VerificationForm } from './VerificationForm.tsx';

const route = getRouteApi('/verify-email');

/** Pantalla del código, después de crear la cuenta. Nunca queda en el historial. */
export function VerifyEmailPage() {
  const { t } = useTranslation();
  const { returnTo = '/' } = route.useSearch();
  const { history } = useRouter();
  const { data: notice } = useQuery(accountNoticeQuery);
  const verification = useVerification();
  // Sin respuesta todavía, o sin red, se queda: el código se puede escribir igual.
  const isPending = notice === undefined || notice?.kind === 'unverified_email';
  // Con la sesión terminada se queda: el mensaje trae el enlace para entrar.
  const isSignedOut = verification.failure?.problem.kind === 'signed_out';
  const isOpen = isPending || verification.isVerified || isSignedOut;

  const leave = useCallback(() => {
    history.replace(returnTo);
  }, [history, returnTo]);

  // Al abrirla sin sesión, o con el correo ya verificado, aquí no hay nada que hacer.
  useEffect(() => {
    if (!isOpen) leave();
  }, [isOpen, leave]);

  useEffect(() => {
    document.title = t('common.pageTitle', { page: t('verifyEmail.title') });
  }, [t]);

  if (!isOpen) return null;
  return (
    <BrandLayout>
      <VerificationForm verification={verification} heading="h1" onLeave={leave} />
    </BrandLayout>
  );
}
