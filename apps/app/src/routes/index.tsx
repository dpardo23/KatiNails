import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/')({
  component: () => (
    <main className="px-4 pt-4 md:px-8 lg:px-12">
      <h1 className="text-title font-semibold tracking-title">Katinails</h1>
    </main>
  ),
});
