import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/')({
  component: () => (
    <main className="mx-auto w-full max-w-md px-4 pt-4">
      <h1 className="font-display text-3xl font-semibold">Katinails</h1>
    </main>
  ),
});
