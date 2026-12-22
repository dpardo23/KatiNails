import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/')({
  component: () => (
    <main className="mx-auto w-full max-w-md px-4 pt-4">
      <h1 className="text-3xl font-semibold tracking-title">Katinails</h1>
    </main>
  ),
});
