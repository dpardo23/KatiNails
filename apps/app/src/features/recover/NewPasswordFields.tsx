import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorReveal } from '../../components/ErrorReveal.tsx';
import { LockIcon } from '../../components/icons.tsx';
import { NewPasswordHelp, PASSWORD_HELP_IDS } from '../../components/NewPasswordHelp.tsx';
import { PasswordEye } from '../../components/PasswordEye.tsx';
import { TextField } from '../../components/TextField.tsx';
import { passwordText } from '../../lib/password-issue.ts';
import type { Recovery } from './use-recovery.ts';

const ERROR_ID = 'password-error';
const CONFIRM_ERROR_ID = 'confirmPassword-error';

/** La contraseña nueva, con sus ayudas, y su confirmación. El ojo muestra las dos. */
export function NewPasswordFields({ recovery }: { recovery: Recovery }) {
  const { t, i18n } = useTranslation();
  const { values, issues, isShown, write, leave } = recovery;
  const [isVisible, setIsVisible] = useState(false);
  const problem = issues.password && passwordText(issues.password, t, i18n.language);
  const error = isShown('password') ? problem : undefined;
  const confirmKey = isShown('confirmPassword') ? issues.confirmPassword : undefined;
  const input = {
    type: isVisible ? 'text' : 'password',
    autoComplete: 'new-password',
    autoCapitalize: 'none',
    spellCheck: false,
    required: true,
    icon: LockIcon,
    hasLongLabel: true,
  };
  return (
    <div className="space-y-4">
      {/* Para que el teléfono guarde la contraseña junto con su correo. */}
      <input type="email" autoComplete="username" value={values.email} readOnly hidden />
      <TextField
        {...input}
        name="password"
        label={t('recover.newPassword')}
        value={values.password}
        onChange={(event) => {
          write('password', event.target.value);
        }}
        onBlur={() => {
          leave('password');
        }}
        aria-invalid={error !== undefined}
        aria-describedby={[...(error ? [ERROR_ID] : []), ...PASSWORD_HELP_IDS].join(' ')}
        action={
          <PasswordEye
            isVisible={isVisible}
            onToggle={() => {
              setIsVisible(!isVisible);
            }}
            controls="password confirmPassword"
          />
        }
      >
        <ErrorReveal id={ERROR_ID} message={error ? { key: error, content: error } : undefined} />
        <NewPasswordHelp
          password={values.password}
          problem={problem}
          hasError={error !== undefined}
        />
      </TextField>
      <TextField
        {...input}
        name="confirmPassword"
        label={t('recover.confirmPassword')}
        value={values.confirmPassword}
        onChange={(event) => {
          write('confirmPassword', event.target.value);
        }}
        onBlur={() => {
          leave('confirmPassword');
        }}
        aria-invalid={confirmKey !== undefined}
        aria-describedby={confirmKey && CONFIRM_ERROR_ID}
      >
        <ErrorReveal
          id={CONFIRM_ERROR_ID}
          message={confirmKey && { key: confirmKey, content: t(confirmKey) }}
        />
      </TextField>
    </div>
  );
}
