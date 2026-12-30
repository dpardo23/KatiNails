import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createRouter } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { showWelcome } from './components/welcome/welcome.ts';
import { startI18n } from './i18n/index.ts';
import { discardExpiredDraft } from './lib/draft.ts';
import { queryClient } from './lib/query-client.ts';
import { watchTabAccount } from './lib/tab-account.ts';
import { routeTree } from './routeTree.gen.ts';
import '@katinails/config/fonts.css';
import './styles.css';

const router = createRouter({ routeTree, context: { queryClient } });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

const root = document.getElementById('root');
if (!root) throw new Error('Falta el elemento #root');

// Solo en la app de Android: la web no carga este código.
if (import.meta.env.MODE === 'android') void showWelcome();

watchTabAccount();
discardExpiredDraft();

// Sin `await` suelto: lo que se descarga al arrancar importa este archivo y esperaría a que termine.
void startI18n().then(() => {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
});
