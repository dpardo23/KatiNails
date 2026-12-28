import { getRouteApi, Link, useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { BrandLayout } from '../../components/BrandLayout.tsx';
import { CheckIcon } from '../../components/icons.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { signedInRoute } from '../../lib/home-route.ts';
import { forgetLogout, wasLoggedOut } from '../../lib/tab-account.ts';
import { LoginForm } from './LoginForm.tsx';
import { PolishStroke } from './PolishStroke.tsx';

const route = getRouteApi('/login');
const LOGGED_OUT_ID = 'logged-out';

export function LoginPage() {
  const { t } = useTranslation();
  const { returnTo } = route.useSearch();
  const router = useRouter();
  // Como llegó: puede traer una barra al final.
  const [ownPath] = useState(() => router.latestLocation.pathname);
  const [isLoggedOut, setIsLoggedOut] = useState(wasLoggedOut);
  const title = t('login.title');

  // Al dibujar solo se lee: React puede dibujar dos veces.
  useEffect(forgetLogout, []);

  return (
    <BrandLayout>
      {/* Al enviar, el aviso ya cumplió: si el envío falla no vuelve a salir. */}
      <div
        onSubmit={() => {
          setIsLoggedOut(false);
        }}
      >
        <LoginForm
          title={title}
          header={
            <PageTitle
              title={title}
              tabTitle={t('common.pageTitle', { page: title })}
              describedBy={isLoggedOut ? LOGGED_OUT_ID : undefined}
            />
          }
          banner={
            isLoggedOut ? (
              <p
                id={LOGGED_OUT_ID}
                role="status"
                className="notice notice-success enter flex gap-2"
              >
                <CheckIcon className="icon-line text-success" />
                {t('session.loggedOut')}
              </p>
            ) : (
              <PolishStroke />
            )
          }
          submitText={t('login.submit')}
          onEntered={() => {
            // Si se fue a otra pantalla mientras esperaba, se queda ahí.
            if (router.latestLocation.pathname !== ownPath) return;
            // Sin sesión, porque la cuenta no tiene rol, va al inicio.
            router.history.replace(signedInRoute(returnTo));
          }}
        >
          <p className="mt-3">
            <Trans
              i18nKey="login.noAccount"
              components={{
                register: <Link to="/register" search={{ returnTo }} className="link-inline" />,
              }}
            />
          </p>
        </LoginForm>
      </div>
    </BrandLayout>
  );
}
