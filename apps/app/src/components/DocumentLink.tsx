import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  href: string;
  className: string;
  children?: ReactNode;
}

/** Documento legal, en otra pestaña: lo que se estaba haciendo sigue aquí. */
export function DocumentLink({ href, className, children }: Props) {
  const { t } = useTranslation();
  return (
    <a href={href} target="_blank" rel="noopener" className={className}>
      {children}
      <span className="sr-only"> {t('register.newTab')}</span>
    </a>
  );
}
