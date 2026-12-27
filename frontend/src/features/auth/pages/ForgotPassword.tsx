import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import AuthLayout from '../../../layouts/AuthLayout';
import Alert from '../../../components/feedback/Alert';
import TextField from '../../../components/ui/TextField';
import { requestPasswordReset } from '../services/authService';
import { forgotPasswordSchema, type ForgotPasswordValues } from '../validation/authSchemas';

export default function ForgotPassword() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await requestPasswordReset(values.email);
      setSentTo(values.email.trim());
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'The request failed. Please try again.');
    }
  });

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter your email address and we will send a reset link."
    >
      {formError ? (
        <Alert variant="error">
          <p>{formError}</p>
        </Alert>
      ) : null}

      {sentTo ? (
        <div className="auth-status">
          <Alert variant="success">
            <p>
              If <strong>{sentTo}</strong> belongs to an account, a reset link is on its way. The
              link expires, so use it soon.
            </p>
          </Alert>
          <p className="form-note">
            If you did not ask for this, you can ignore the email. Your password stays the same.
          </p>
          <Link to="/login" className="btn btn-secondary">
            Back to login
          </Link>
        </div>
      ) : (
        <form className="form" onSubmit={onSubmit} noValidate>
          <TextField
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            error={errors.email?.message}
            {...register('email')}
          />
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
              {isSubmitting ? <span className="spinner" aria-hidden="true" /> : null}
              {isSubmitting ? 'Sending…' : 'Send reset link'}
            </button>
          </div>
        </form>
      )}

      <p className="auth-switch">
        Remembered it? <Link to="/login">Log in</Link>
      </p>
    </AuthLayout>
  );
}
