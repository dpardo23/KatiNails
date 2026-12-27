import { createFileRoute } from '@tanstack/react-router';
import { PageTitle } from '../components/PageTitle.tsx';

export const Route = createFileRoute('/')({
  component: () => (
    <main className="px-4 pt-4 md:px-8 lg:px-12">
      <PageTitle title="Katinails" tabTitle="Katinails" />
    </main>
  ),
});
