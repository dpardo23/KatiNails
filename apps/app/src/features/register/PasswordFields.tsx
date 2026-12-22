import { checkPassword, passwordStrength } from '@katinails/domain';
import { useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { CheckIcon, CircleIcon, EyeIcon, EyeOffIcon } from '../../components/icons.tsx';
import { formPhone, type RegisterFormValues } from './form-values.ts';
import { TextField } from './TextField.tsx';

const STRENGTH = {
  none: { text: 'register.strengthNone', bars: 0, color: '' },
  weak: { text: 'register.strengthWeak', bars: 1, color: 'bg-danger' },
  fair: { text: 'register.strengthFair', bars: 2, color: 'bg-warning' },
  strong: { text: 'register.strengthStrong', bars: 3, color: 'bg-success' },
} as const;

function Requirement({ isMet, text }: { isMet: boolean; text: string }) {
  const { t } = useTranslation();
  const Icon = isMet ? CheckIcon : CircleIcon;
  return (
    <li className={`flex items-center gap-2 ${isMet ? 'text-success' : 'text-muted'}`}>
      <Icon className="size-5 shrink-0" />
      <span>
        {text}
        <span className="sr-only">
          {': '}
          {t(isMet ? 'register.requirementMet' : 'register.requirementPending')}
        </span>
      </span>
    </li>
  );
}

function PasswordHelp() {
  const { t } = useTranslation();
  const { control, getValues } = useFormContext<RegisterFormValues>();
  // Las reglas miran también el nombre, el correo y el celular.
  useWatch({ control });
  const values = getValues();
  const { password, email, firstNames, paternalLastName, maternalLastName } = values;
  const problems = checkPassword(password, {
    names: [firstNames, paternalLastName, maternalLastName],
    email,
    phone: formPhone(values),
  });
  const isEmpty = password === '';
  const { text, bars, color } = STRENGTH[isEmpty ? 'none' : passwordStrength(password)];

  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="flex gap-1.5" aria-hidden="true">
          {[1, 2, 3].map((bar) => (
            <span
              key={bar}
              className={`h-1.5 flex-1 rounded-full ${bar <= bars ? color : 'bg-line-soft'}`}
            />
          ))}
        </div>
        <p role="status" className="mt-1.5 min-h-10 text-muted">
          {t(text)}
        </p>
      </div>
      <ul aria-label={t('register.passwordRequirements')} className="space-y-1.5">
        <Requirement
          isMet={!problems.includes('too_short')}
          text={t('register.passwordRequirementLength')}
        />
        <Requirement
          isMet={!isEmpty && !problems.includes('personal')}
          text={t('register.passwordRequirementPersonal')}
        />
      </ul>
    </div>
  );
}

export function PasswordFields({ onLeavePassword }: { onLeavePassword: () => void }) {
  const { t } = useTranslation();
  const [isVisible, setIsVisible] = useState(false);
  const type = isVisible ? 'text' : 'password';
  const Eye = isVisible ? EyeOffIcon : EyeIcon;
  const shared = {
    type,
    autoComplete: 'new-password',
    autoCapitalize: 'none',
    spellCheck: false,
    required: true,
  } as const;

  return (
    <>
      <TextField
        {...shared}
        name="password"
        hint={t('register.passwordHint')}
        onLeave={onLeavePassword}
        action={
          <button
            type="button"
            aria-label={t(isVisible ? 'register.passwordHide' : 'register.passwordShow')}
            aria-controls="password passwordConfirm"
            onClick={() => {
              setIsVisible(!isVisible);
            }}
            className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center rounded-lg text-muted hover:text-ink"
          >
            <Eye className="size-6" />
          </button>
        }
      />
      <PasswordHelp />
      <TextField {...shared} name="passwordConfirm" />
    </>
  );
}
