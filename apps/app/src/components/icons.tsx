import type { ReactNode } from 'react';

interface IconProps {
  className?: string;
}

/** Íconos decorativos: el texto de al lado dice lo mismo. */
function Icon({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  );
}

export const AlertIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5M12 16h.01" />
  </Icon>
);

export const CheckIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12.5 2.5 2.5L16 9.5" />
  </Icon>
);

export const CircleIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="9" />
  </Icon>
);

const EYE = 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z';

export const EyeIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <path d={EYE} />
    <circle cx="12" cy="12" r="3" />
  </Icon>
);

export const EyeOffIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <path d={EYE} />
    <circle cx="12" cy="12" r="3" />
    <path d="m4 4 16 16" />
  </Icon>
);

export const SpinnerIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <path d="M21 12a9 9 0 1 1-6.2-8.6" />
  </Icon>
);
