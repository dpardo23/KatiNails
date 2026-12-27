import { useEffect, useRef } from 'react';

interface Props {
  title: string;
  /** Título de la pestaña. */
  tabTitle: string;
}

/** Título de una pantalla. Al llegar recibe el foco: el lector de pantalla dice dónde está. */
export function PageTitle({ title, tabTitle }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    document.title = tabTitle;
  }, [tabTitle]);

  return (
    <h1 ref={heading} tabIndex={-1} className="text-title font-semibold tracking-title">
      {title}
    </h1>
  );
}
