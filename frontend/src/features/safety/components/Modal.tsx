import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

/** Small accessible modal. Escape and the backdrop close it. */
export default function Modal({ title, onClose, children, footer }: Props) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    panel.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="phase6-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        className="phase6-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={panel}
      >
        <header className="phase6-modal-head">
          <h2>{title}</h2>
          <button type="button" className="btn btn-secondary" onClick={onClose} aria-label="Close">
            Close
          </button>
        </header>
        <div className="phase6-modal-body">{children}</div>
        {footer && <footer className="phase6-modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}
