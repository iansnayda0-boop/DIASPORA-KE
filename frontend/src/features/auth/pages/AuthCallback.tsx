import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, MailWarning } from 'lucide-react';
import AuthLayout from '../../../layouts/AuthLayout';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { isSupabaseConfigured } from '../../../services/supabase';
import { readLinkError, waitForSession } from '../services/linkSession';

type Status = 'checking' | 'verified' | 'error';

export default function AuthCallback() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status>('checking');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function completeLink() {
      const linkError = readLinkError();
      if (linkError) {
        if (active) {
          setMessage(linkError);
          setStatus('error');
        }
        return;
      }

      if (!isSupabaseConfigured) {
        if (active) {
          setMessage('Supabase is not configured on this build.');
          setStatus('error');
        }
        return;
      }

      // supabase-js exchanges the one-time code on its own. Wait for the result.
      const session = await waitForSession();
      if (!active) return;

      if (session) {
        setStatus('verified');
        return;
      }

      setMessage(
        'This confirmation link is not valid, or it has expired. Log in, then ask for a new verification email.',
      );
      setStatus('error');
    }

    void completeLink().catch(() => {
      if (active) {
        setMessage('The confirmation link could not be checked. Please try again.');
        setStatus('error');
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (status !== 'verified') return;
    const timer = window.setTimeout(() => navigate('/dashboard', { replace: true }), 2500);
    return () => window.clearTimeout(timer);
  }, [status, navigate]);

  if (status === 'checking') {
    return <LoadingScreen message="Confirming your email address…" />;
  }

  return (
    <AuthLayout
      title={status === 'verified' ? 'Email confirmed' : 'We could not confirm your email'}
      subtitle={
        status === 'verified'
          ? 'Your account is ready. You are being taken to your dashboard.'
          : 'The link may have expired, or it was already used.'
      }
    >
      <div className="auth-status">
        <span
          className={`auth-status-icon${status === 'error' ? ' is-error' : ''}`}
          aria-hidden="true"
        >
          {status === 'verified' ? <CheckCircle2 size={22} /> : <MailWarning size={22} />}
        </span>

        {status === 'verified' ? (
          <>
            <Alert variant="success">
              <p>Your email address is confirmed.</p>
            </Alert>
            <div className="form-actions">
              <Link to="/dashboard" className="btn btn-primary">
                Continue to dashboard
              </Link>
            </div>
          </>
        ) : (
          <>
            <Alert variant="error">
              <p>{message}</p>
            </Alert>
            <div className="form-actions">
              <Link to="/login" className="btn btn-primary">
                Go to login
              </Link>
              <Link to="/forgot-password" className="btn btn-secondary">
                Reset my password
              </Link>
            </div>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
