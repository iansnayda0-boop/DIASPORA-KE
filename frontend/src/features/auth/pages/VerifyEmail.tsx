import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import AuthLayout from '../../../layouts/AuthLayout';
import Alert from '../../../components/feedback/Alert';
import { resendVerificationEmail } from '../services/authService';

interface LocationState {
  email?: string;
  justRegistered?: boolean;
}

export default function VerifyEmail() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const state = (location.state ?? {}) as LocationState;
  const email = state.email ?? searchParams.get('email') ?? '';

  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleResend() {
    setError(null);
    setMessage(null);
    setSending(true);
    try {
      const result = await resendVerificationEmail(email);
      setMessage(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The email could not be sent.');
    } finally {
      setSending(false);
    }
  }

  return (
    <AuthLayout
      title={state.justRegistered ? 'Check your inbox' : 'Verify your email address'}
      subtitle="Email verification shows that you control this address. It is not proof of identity."
    >
      <div className="auth-status">
        <span className="auth-status-icon" aria-hidden="true">
          <MailCheck size={22} />
        </span>

        <p style={{ margin: 0 }}>
          We sent a verification link{email ? ' to ' : '.'}
          {email ? <span className="auth-email">{email}</span> : null}
        </p>

        <p className="form-note">
          Open the link in that email to confirm your address. If you do not see it, check your
          spam or junk folder.
        </p>

        {message ? (
          <Alert variant="success">
            <p>{message}</p>
          </Alert>
        ) : null}

        {error ? (
          <Alert variant="error">
            <p>{error}</p>
          </Alert>
        ) : null}

        <div className="form-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleResend}
            disabled={sending || !email}
          >
            {sending ? <span className="spinner spinner-dark" aria-hidden="true" /> : null}
            {sending ? 'Sending…' : 'Resend verification email'}
          </button>
          <Link to="/login" className="btn btn-primary">
            Go to login
          </Link>
        </div>

        {!email ? (
          <p className="form-note">
            Enter your email address on the login page and try again, so we can resend the link.
          </p>
        ) : null}
      </div>
    </AuthLayout>
  );
}
