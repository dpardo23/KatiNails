import { VERIFICATION_CODE_LENGTH } from '@katinails/domain';
import type { ClipboardEvent, Ref, SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Brush } from '../../components/Brush.tsx';
import { toCode } from './code.ts';

const PLACES = Array.from({ length: VERIFICATION_CODE_LENGTH }, (_, index) => index);

interface Props {
  ref: Ref<HTMLInputElement>;
  code: string;
  onWrite: (text: string) => void;
  isInvalid: boolean;
  /** Correo verificado: un pincel pinta las casillas y ya no se escribe. */
  isPainted: boolean;
  describedBy: string;
}

/** Se escribe siempre al final: el cursor no se ve y en medio del código confundiría. */
function keepAtEnd({ currentTarget }: SyntheticEvent<HTMLInputElement>) {
  const { length } = currentTarget.value;
  if (currentTarget.selectionStart !== length) currentTarget.setSelectionRange(length, length);
}

/** Seis casillas dibujadas y, encima, un solo campo transparente que recibe lo escrito. */
export function CodeField({ ref, code, onWrite, isInvalid, isPainted, describedBy }: Props) {
  const { t } = useTranslation();
  const active = Math.min(code.length, VERIFICATION_CODE_LENGTH - 1);

  /** Lo pegado reemplaza todo: completa el código aunque ya hubiera algo escrito. */
  function paste(event: ClipboardEvent) {
    const pasted = toCode(event.clipboardData.getData('text'));
    if (pasted === '') return;
    event.preventDefault();
    onWrite(pasted);
  }

  return (
    <div className="code-field" data-invalid={isInvalid}>
      <div className="flex gap-2" aria-hidden="true">
        {PLACES.map((place) => (
          <span
            key={place}
            data-testid="code-box"
            data-filled={place < code.length}
            data-active={place === active}
            className="code-box"
          >
            {code[place] ? <span className="pop">{code[place]}</span> : null}
            {isPainted ? <span className="progress-polish code-polish">{code[place]}</span> : null}
          </span>
        ))}
      </div>
      {isPainted ? (
        <span className="code-brush" aria-hidden="true">
          <Brush />
        </span>
      ) : (
        <input
          ref={ref}
          id="code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          spellCheck={false}
          required
          aria-label={t('verifyEmail.code')}
          aria-invalid={isInvalid}
          aria-describedby={describedBy}
          value={code}
          onChange={(event) => {
            onWrite(event.target.value);
          }}
          onPaste={paste}
          onSelect={keepAtEnd}
          className="code-input"
        />
      )}
    </div>
  );
}
