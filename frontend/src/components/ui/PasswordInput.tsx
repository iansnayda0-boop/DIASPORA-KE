import { forwardRef, useId, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { passwordChecks, passwordStrength } from '../../features/auth/validation/authSchemas';
import '../../styles/forms.css';

interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  error?: string;
  hint?: string;
  /** Show the live requirement list. The value is read from the field itself. */
  showStrength?: boolean;
  value?: string;
}

const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput(
  { label, error, hint, showStrength = false, id, value, ...rest },
  ref,
) {
  const [visible, setVisible] = useState(false);
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const errorId = error ? `${fieldId}-error` : undefined;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  const current = typeof value === 'string' ? value : '';
  const checks = passwordChecks(current);
  const strength = passwordStrength(current);
  const strengthClass = strength.score <= 2 ? 'is-weak' : 'is-met';

  return (
    <div className="field">
      <label className="field-label" htmlFor={fieldId}>
        {label}
      </label>
      <div className="input-with-adornment">
        <input
          ref={ref}
          id={fieldId}
          type={visible ? 'text' : 'password'}
          className="input"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          value={value}
          {...rest}
        />
        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
        >
          {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
      {hint ? (
        <p className="field-hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="field-error" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
      {showStrength ? (
        <div className="strength">
          <div className="strength-bar" aria-hidden="true">
            {[0, 1, 2, 3].map((segment) => (
              <span
                key={segment}
                className={[
                  'strength-segment',
                  strength.score > segment ? strengthClass : 'is-empty',
                ].join(' ')}
              />
            ))}
          </div>
          <p className="strength-caption" aria-live="polite">
            {strength.label}
          </p>
          <ul className="requirement-list">
            {checks.map((check) => (
              <li key={check.label} data-met={check.met}>
                {check.met ? '✓' : '•'} {check.label}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
});

export default PasswordInput;
