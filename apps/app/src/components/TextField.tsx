import type { ComponentProps, ComponentType, ReactNode } from 'react';

interface Props extends Omit<ComponentProps<'input'>, 'placeholder' | 'className'> {
  name: string;
  /** Igual al nombre, salvo que la página de abajo ya use ese. */
  id?: string;
  label: string;
  /** Con la letra muy grande, la etiqueta ocupa dos renglones y el campo crece. */
  hasLongLabel?: boolean;
  /** Dibujo a la izquierda, dentro del campo. */
  icon: ComponentType<{ className?: string }>;
  /** Control o dibujo a la derecha, sobre el campo. */
  action?: ReactNode;
  /** Debajo del campo: su error y su ayuda. */
  children?: ReactNode;
}

/** Campo de texto con etiqueta flotante. */
export function TextField({
  name,
  id = name,
  label,
  hasLongLabel = false,
  icon: Icon,
  action,
  children,
  ...input
}: Props) {
  return (
    <div className="@container min-w-0">
      <div className="group relative">
        {/* El espacio en `placeholder` le dice al CSS si el campo está vacío. */}
        <input
          type="text"
          {...input}
          placeholder=" "
          name={name}
          id={id}
          className={`field field-floating peer ${action ? 'pr-11' : ''} ${hasLongLabel ? '@max-[16rem]:min-h-21 @max-[16rem]:pt-13' : ''}`}
        />
        {/* Con la letra muy grande, su lugar es para la etiqueta. */}
        <Icon className="pointer-events-none absolute inset-y-0 left-3.5 my-auto size-5 text-muted transition-colors duration-(--duration-quick) group-focus-within:text-brand @max-[12rem]:hidden" />
        <label
          htmlFor={id}
          className={`floating-label ${hasLongLabel ? '@max-[16rem]:right-11' : ''}`}
        >
          {label}
        </label>
        {action}
      </div>
      {children}
    </div>
  );
}
