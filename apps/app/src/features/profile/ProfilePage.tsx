import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BrandLayout } from '../../components/BrandLayout.tsx';
import { LogoutIcon, UserIcon } from '../../components/icons.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { logOut } from '../../lib/logout.ts';

export function ProfilePage() {
  const { t } = useTranslation();
  const router = useRouter();
  const title = t('session.profileTitle');

  // Lista desde ahora: al salir se abre al instante, también sin conexión.
  useEffect(() => {
    router.loadRouteChunk(router.routesByPath['/login'])?.catch(() => undefined);
  }, [router]);

  function leave() {
    logOut();
    void router.navigate({ to: '/login' });
  }

  return (
    <BrandLayout>
      <span className="pop flex size-12 items-center justify-center rounded-full bg-selected text-brand">
        <UserIcon className="size-6" />
      </span>
      <div className="mt-4">
        <PageTitle title={title} tabTitle={t('common.pageTitle', { page: title })} />
      </div>
      <button
        type="button"
        onClick={leave}
        className="button-secondary mt-6 flex w-full items-center justify-center gap-2"
      >
        <LogoutIcon className="size-5" />
        {t('session.logout')}
      </button>
    </BrandLayout>
  );
}
