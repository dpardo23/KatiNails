import { getRouteApi, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BrandLayout } from '../../components/BrandLayout.tsx';
import { ErrorReveal } from '../../components/ErrorReveal.tsx';
import { MailIcon, SpinnerIcon } from '../../components/icons.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { StepProgress } from '../../components/StepProgress.tsx';
import { TextField } from '../../components/TextField.tsx';
import { TurnstileBox } from '../../components/TurnstileBox.tsx';
import { keepFocus } from '../../lib/keep-focus.ts';
import { useOnline } from '../../lib/use-online.ts';
import { useTurnstile } from '../../lib/use-turnstile.ts';
import { CodeSection } from './CodeSection.tsx';
import { STEPS } from './form.ts';
import { NewPasswordFields } from './NewPasswordFields.tsx';
import { RecoverNotice } from './RecoverNotice.tsx';
import { type Recovery, useRecovery } from './use-recovery.ts';

const route = getRouteApi('/recover');
const SENT_ID = 'recover-sent';
const EMAIL_ERROR_ID = 'email-error';

function EmailField({ recovery }: { recovery: Recovery }) {
  const { t } = useTranslation();
  const { values, issues, isShown, write, leave } = recovery;
  const key = isShown('email') ? issues.email : undefined;
  return (
    <TextField
      name="email"
      label={t('recover.email')}
      icon={MailIcon}
      type="email"
      inputMode="email"
      autoComplete="email"
      autoCapitalize="none"
      spellCheck={false}
      required
      value={values.email}
      onChange={(event) => {
        write('email', event.target.value);
      }}
      onBlur={() => {
        leave('email');
      }}
      aria-invalid={key !== undefined}
      aria-describedby={key && EMAIL_ERROR_ID}
    >
      <ErrorReveal id={EMAIL_ERROR_ID} message={key && { key, content: t(key) }} />
    </TextField>
  );
}

/** A qué correo se envió, sin decir si tiene cuenta, y cómo corregirlo. */
function SentTo({ email, onEdit }: { email: string; onEdit: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex gap-3">
      <span className="pop flex size-11 shrink-0 items-center justify-center rounded-full bg-selected text-brand">
        <MailIcon className="size-5" />
      </span>
      <div className="min-w-0">
        <p id={SENT_ID} className="text-pretty">
          {t('recover.sent')}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="min-w-0 font-medium wrap-anywhere">{email}</span>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={onEdit}
            className="link-inline text-left"
          >
            {t('recover.editEmail')}
          </button>
        </p>
      </div>
    </div>
  );
}

/** Recuperar la contraseña, en dos pasos: el correo; el código y la contraseña nueva. */
export function RecoverPage() {
  const { t, i18n } = useTranslation();
  const { returnTo } = route.useSearch();
  const isOnline = useOnline();
  const turnstile = useTurnstile(i18n.language, 'recover');
  const recovery = useRecovery(returnTo, turnstile);
  const { step, entry, values, sending, notice, submit, editEmail } = recovery;
  const title = t('recover.title');
  const current = STEPS.indexOf(step);
  const progress = t('recover.progress', { current: current + 1, total: STEPS.length });
  const isFirst = step === 'email';
  const isSubmitting = sending === (isFirst ? 'request' : 'confirm');

  return (
    <BrandLayout>
      <form
        noValidate
        aria-label={title}
        aria-busy={sending !== undefined}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <StepProgress
          label={progress}
          names={[t('register.stepEmail'), t('register.stepPassword')]}
          current={current}
        />
        <div className="mt-8">
          <PageTitle title={title} tabTitle={t('common.pageTitle', { page: title })} />
        </div>
        {/* Siempre presente: al cambiar de paso, el lector de pantalla dice cuál es. */}
        <p role="status" className="sr-only">
          {progress}
        </p>
        {/* Mientras se envía no se edita: la respuesta habla de lo que se envió. */}
        <div key={step} data-entry={entry} inert={sending !== undefined} className="step-question">
          {isFirst ? (
            <>
              <p className="mt-1 mb-6 text-balance text-muted">{t('recover.intro')}</p>
              <EmailField recovery={recovery} />
            </>
          ) : (
            <div className="mt-4 space-y-5">
              <SentTo email={values.email} onEdit={editEmail} />
              <CodeSection recovery={recovery} sentId={SENT_ID} />
              <NewPasswordFields recovery={recovery} />
            </div>
          )}
        </div>
        <div className="mt-4">
          <TurnstileBox {...turnstile} />
        </div>
        {/* Con el paso como clave, el botón es otro: aparece en su lugar en vez de saltar. */}
        <div key={`${step}-actions`} data-entry={entry} className="step-actions">
          {notice ? (
            <div className="mb-3">
              <RecoverNotice notice={notice} />
            </div>
          ) : null}
          <button
            type="submit"
            onMouseDown={keepFocus}
            disabled={sending !== undefined || !isOnline}
            className="button-primary py-2"
          >
            {isSubmitting ? <SpinnerIcon className="size-5 motion-safe:animate-spin" /> : null}
            {t(isFirst ? 'recover.send' : 'recover.save')}
          </button>
          {isFirst ? (
            <p className="mt-1 text-center">
              <Link to="/login" search={{ returnTo }} onMouseDown={keepFocus} className="link">
                {t('recover.backToLogin')}
              </Link>
            </p>
          ) : null}
        </div>
      </form>
    </BrandLayout>
  );
}
