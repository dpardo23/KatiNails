import { createFileRoute, Link } from '@tanstack/react-router';

export const Route = createFileRoute('/')({
  component: () => (
    <main className="p-4 font-sans">
      <h1>Katinails</h1>
      {/* Spike T-08 (no se fusiona): accesos a las pantallas de prueba. */}
      <nav className="my-4 flex flex-col gap-2">
        <Link to="/spike/huella" className="rounded border p-3">
          Spike T-08 · Huella
        </Link>
        <Link to="/spike/google" className="rounded border p-3">
          Spike T-08 · Google
        </Link>
      </nav>
    </main>
  ),
});
