import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useSearch } from '@tanstack/react-router';
import type { MouseEvent, ReactNode } from 'react';
import { accountNoticeQuery, setAccountNotice } from '../../lib/account-notice.ts';
import { rememberLoginEmail } from '../../lib/login-email.ts';
import { opensElsewhere } from '../../lib/opens-elsewhere.ts';
import { parseReturnTo } from '../../lib/return-to.ts';

/** Enlace a "/login", con el correo ya escrito, que después vuelve a la página en la que está. */
export function SignInAgainLink({ children }: { children?: ReactNode }) {
  const queryClient = useQueryClient();
  const { data: notice } = useQuery(accountNoticeQuery);
  const { href } = useLocation();
  // A la pantalla del código no se vuelve: vale la página que ella ya traía.
  const { returnTo = href } = useSearch({ strict: false });

  function open(event: MouseEvent) {
    if (opensElsewhere(event)) return;
    if (notice?.kind === 'unverified_email') rememberLoginEmail(notice.email);
    // El diálogo está fuera de las rutas: no se cierra al cambiar de pantalla.
    event.currentTarget.closest('dialog')?.close();
    void setAccountNotice(queryClient, null);
  }

  return (
    // Reemplaza la entrada: al volver de "/login" el historial queda como estaba.
    <Link
      to="/login"
      search={{ returnTo: parseReturnTo(returnTo) }}
      replace
      onClick={open}
      className="link-inline"
    >
      {children}
    </Link>
  );
}
