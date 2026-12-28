import { QueryClient } from '@tanstack/react-query';

/** Lo consultado a la base. Uno solo: al cerrar sesión se borra desde fuera de las pantallas. */
export const queryClient = new QueryClient();
