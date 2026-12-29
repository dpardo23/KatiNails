import { missingPasswordRules, PASSWORD_RULES } from '@katinails/domain';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from './icons.tsx';

const STATUS_ID = 'password-status';
const HINT_ID = 'password-hint';
/** Lo que describe al campo de la contraseña nueva. */
export const PASSWORD_HELP_IDS = [STATUS_ID, HINT_ID];

/** Un tramo por regla cumplida, sin orden. Solo se llena entera con una contraseña que vale. */
function PasswordBar({ password, isReady }: { password: string; isReady: boolean }) {
  const met = PASSWORD_RULES.length - missingPasswordRules(password).length;
  const lit = isReady ? met : Math.min(met, PASSWORD_RULES.length - 1);
  return (
    <div className="mt-2 flex gap-1.5 lg:mt-2.5" aria-hidden="true" data-testid="password-bar">
      {PASSWORD_RULES.map((rule, index) => (
        <span
          key={rule}
          data-lit={index < lit}
          data-ready={isReady}
          className="group h-1.5 flex-1 overflow-hidden rounded-full bg-line-soft"
        >
          <span className="block h-full origin-left scale-x-0 rounded-full bg-warning-icon transition-[scale,background-color] duration-(--duration-base) ease-smooth group-data-[lit=true]:scale-x-100 group-data-[ready=true]:bg-success" />
        </span>
      ))}
    </div>
  );
}

interface Props {
  password: string;
  /** Lo que le falta a la contraseña, si no vale todavía. */
  problem: string | undefined;
  /** El campo ya muestra su error. */
  hasError: boolean;
}

/** Ayuda de una contraseña nueva: la barra, lo que falta y la idea de usar una frase. */
export function NewPasswordHelp({ password, problem, hasError }: Props) {
  const { t } = useTranslation();
  const isReady = problem === undefined && !hasError;
  return (
    <>
      <PasswordBar password={password} isReady={isReady} />
      {/* Una sola línea: si el error ya lo dice arriba, aquí no se repite. */}
      <p
        id={STATUS_ID}
        role="status"
        className={problem ? 'field-hint' : 'field-hint flex items-center gap-1 text-success'}
      >
        {isReady ? <CheckIcon className="pop size-4" /> : null}
        {hasError ? null : (problem ?? t('register.passwordReady'))}
      </p>
      <p id={HINT_ID} className="mt-1 text-hint text-muted">
        {t('register.passwordHint')}
      </p>
    </>
  );
}
