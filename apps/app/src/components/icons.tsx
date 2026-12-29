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
      strokeWidth="1.75"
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

export const CheckIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);

export const UserIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6" />
  </Icon>
);

export const MailIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="m4 7.5 8 6 8-6" />
  </Icon>
);

export const LockIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <rect x="4.5" y="10.5" width="15" height="10" rx="3" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </Icon>
);

export const ShieldIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <path d="M12 3 5 5.5V11c0 4.5 2.8 8 7 10 4.2-2 7-5.5 7-10V5.5Z" />
    <path d="m9 11.5 2.2 2.2L15.2 9.700" />
  </Icon>
);

export const GlobeIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.300 6.400-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
  </Icon>
);

export const ChevronIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <path d="m7 10 5 5 5-5" />
  </Icon>
);

export const LogoutIcon = ({ className = '' }: IconProps) => (
  <Icon className={className}>
    <path d="M13.5 4H8a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h5.5M10.5 12H20M16.5 8.5 20 12l-3.5 3.5" />
  </Icon>
);
