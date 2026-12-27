import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import '../../styles/forms.css';

type AlertVariant = 'error' | 'success' | 'info';

interface Props {
  variant: AlertVariant;
  children: ReactNode;
}

const ICONS = {
  error: AlertCircle,
  success: CheckCircle2,
  info: Info,
} as const;

export default function Alert({ variant, children }: Props) {
  const Icon = ICONS[variant];
  return (
    <div
      className={`alert alert-${variant}`}
      role={variant === 'error' ? 'alert' : 'status'}
      aria-live={variant === 'error' ? 'assertive' : 'polite'}
    >
      <span className="alert-icon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <div>{children}</div>
    </div>
  );
}
