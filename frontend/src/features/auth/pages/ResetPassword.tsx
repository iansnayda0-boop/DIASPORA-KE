import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import AuthLayout from '../../../layouts/AuthLayout';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import PasswordInput from '../../../components/ui/PasswordInput';
import { isSupabaseConfigured } from '../../../services/supabase';
import { signOut, updatePassword } from '../services/authService';
import { readLinkError, waitForSession } from '../services/linkSession';
import { resetPasswordSchema, type ResetPasswordValues } from '../validation/authSchemas';

type Status = 'checking' | 'ready' | 'invalid';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status>('checking');
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const password = watch('password');

  useEffect(() => {
    let active = true;

    async function establishRecoverySession() {
      const linkError = readLinkError();
      if (linkError) {
        setFormError(linkError);
        setStatus('invalid');
        return;
      }

      if (!isSupabaseConfigured) {
        setStatus('invalid');
        return;
      }

      // The reset link carries a one-time code. supabase-js exchanges it while
      // the page loads, so this page only waits for the session to appear.
      const session = await waitForSession();
      if (!active) return;
      setStatus(session ? 'ready' : 'invalid');
    }

    void establishRecoverySession().catch(() => {
      if (active) setStatus('invalid');
    });

    return () => {
      active = false;
    };
  }, []);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await updatePassword(values.password);
      // End the recovery session so the member logs in with the new password.
      await signOut();
      navigate('/login', { replace: true, state: { passwordReset: true } });
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'The password could not be changed.');
    }
  });

  if (status === 'checking') {
    return <LoadingScreen message="Checking your reset link…" />;
  }

  if (status === 'invalid') {
    return (
      <AuthLayout
        title="This reset link is not valid"
        subtitle="Reset links expire and can only be used once."
      >
        <div className="auth-status">
          <Alert variant="error">
            <p>
              {formError ??
                'We could not open a recovery session from this link. Ask for a new link and use it within the time shown in the email.'}
            </p>
          </Alert>          <div className="form-actions">
            <Link to="/forgot-password" className="btn btn-primary">
              Request a new link
            </Link>
            <Link to="/login" className="btn btn-secondary">
              Back to login
            </Link>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password" subtitle="Use at least 8 characters with a letter and a number.">
      {formError ? (
        <Alert variant="error">
          <p>{formError}</p>
        </Alert>
      ) : null}

      <form className="form" onSubmit={onSubmit} noValidate>
        <PasswordInput
          label="New password"
          autoComplete="new-password"
          showStrength
          value={password}
          error={errors.password?.message}
          {...register('password')}
        />
        <PasswordInput
          label="Confirm new password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting ? <span className="spinner" aria-hidden="true" /> : null}
            {isSubmitting ? 'Saving…' : 'Save new password'}
          </button>
        </div>
      </form>
    </AuthLayout>
  );
}
