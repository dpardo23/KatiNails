import { useTranslation } from 'react-i18next';
import { EyeIcon, EyeOffIcon } from './icons.tsx';

interface Props {
  isVisible: boolean;
  onToggle: () => void;
  /** Campos que muestra u oculta. */
  controls?: string;
}

/** Botón que muestra u oculta lo escrito en la contraseña. */
export function PasswordEye({ isVisible, onToggle, controls = 'password' }: Props) {
  const { t } = useTranslation();
  const Eye = isVisible ? EyeOffIcon : EyeIcon;
  return (
    <button
      type="button"
      aria-label={t(isVisible ? 'register.passwordHide' : 'register.passwordShow')}
      aria-controls={controls}
      onClick={onToggle}
      className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center rounded-lg text-muted hover:text-ink"
    >
      <Eye className="size-6" />
    </button>
  );
}
