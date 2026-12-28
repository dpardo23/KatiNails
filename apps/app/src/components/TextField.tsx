import type { ComponentProps, ComponentType, ReactNode } from 'react';

interface Props extends Omit<ComponentProps<'input'>, 'id' | 'placeholder' | 'className'> {
  name: string;
  label: string;
  /** Dibujo a la izquierda, dentro del campo. */
  icon: ComponentType<{ className?: string }>;
  /** Control o dibujo a la derecha, sobre el campo. */
  action?: ReactNode;
  /** Debajo del campo: su error y su ayuda. */
  children?: ReactNode;
}

/** Campo de texto con etiqueta flotante. */
export function TextField({ name, label, icon: Icon, action, children, ...input }: Props) {
  return (
    <div className="min-w-0">
      <div className="group relative">
        {/* El espacio en `placeholder` le dice al CSS si el campo está vacío. */}
        <input
          type="text"
          {...input}
          placeholder=" "
          name={name}
          id={name}
          className="field field-floating peer"
        />
        <Icon className="pointer-events-none absolute inset-y-0 left-3.5 my-auto size-5 text-muted transition-colors duration-(--duration-quick) group-focus-within:text-brand" />
        <label htmlFor={name} className="floating-label">
          {label}
        </label>
        {action}
      </div>
      {children}
    </div>
  );
}
