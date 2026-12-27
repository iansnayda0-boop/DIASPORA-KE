import { Link } from 'react-router-dom';
import { Compass, Construction } from 'lucide-react';

interface Props {
  title: string;
  /** Leave empty for a page that does not exist at all. */
  phase?: string;
}

/**
 * Honest placeholder for routes that are not built yet, and for an unknown
 * address. It exists only so the navigation has no dead ends.
 */
export default function ComingSoon({ title, phase }: Props) {
  const planned = Boolean(phase);

  return (
    <main id="main" className="container" style={{ padding: '4rem 1.25rem' }}>
      <div className="card" style={{ maxWidth: 640, margin: '0 auto', textAlign: 'center' }}>
        {planned ? (
          <Construction size={28} color="var(--brand-gold)" aria-hidden="true" />
        ) : (
          <Compass size={28} color="var(--brand-gold)" aria-hidden="true" />
        )}

        <h1 style={{ fontSize: '1.6rem', marginTop: '0.75rem' }}>{title}</h1>

        <p className="muted">
          {planned
            ? `This page is not built yet. It is planned for ${phase} of the development plan.`
            : 'This address does not match any page in Diaspora KE. Check the link, or start from the home page.'}
        </p>

        <div className="form-actions" style={{ justifyContent: 'center' }}>
          <Link to="/" className="btn btn-secondary">
            Back to home
          </Link>
          {planned ? null : (
            <Link to="/login" className="btn btn-primary">
              Log in
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
