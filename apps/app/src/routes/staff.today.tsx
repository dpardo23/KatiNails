import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageTitle } from '../components/PageTitle.tsx';

export const Route = createFileRoute('/staff/today')({
  component: function TodayPage() {
    const { t } = useTranslation();
    const title = t('today.title');
    return (
      <main className="px-4 pt-4 md:px-8 lg:px-12">
        <PageTitle title={title} tabTitle={t('common.pageTitle', { page: title })} />
      </main>
    );
  },
});
