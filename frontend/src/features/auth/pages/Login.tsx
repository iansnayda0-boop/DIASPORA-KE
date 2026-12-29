import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import AuthLayout from '../../../layouts/AuthLayout';
import Alert from '../../../components/feedback/Alert';
import TextField from '../../../components/ui/TextField';
import PasswordInput from '../../../components/ui/PasswordInput';
import { useAuth } from '../../../context/AuthContext';
import { loginSchema, type LoginValues } from '../validation/authSchemas';

interface LocationState {
  from?: string;
  passwordReset?: boolean;
  registered?: string;
  signOutError?: string;
}

export default function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? {}) as LocationState;

  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await signIn(values.email, values.password);
      navigate(state.from ?? '/dashboard', { replace: true });
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Login failed. Please try again.');
    }
  });

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to your Diaspora KE account.">
      {state.passwordReset ? (
        <Alert variant="success">
          <p>Your password was changed. Log in with your new password.</p>
        </Alert>
      ) : null}

      {state.signOutError ? (
        <Alert variant="error">
          <p>{state.signOutError}</p>
        </Alert>
      ) : null}

      {formError ? (
        <Alert variant="error">
          <p>{formError}</p>
        </Alert>
      ) : null}

      <form className="form" onSubmit={onSubmit} noValidate>
        <TextField
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          error={errors.email?.message}
          {...register('email')}
        />

        <PasswordInput
          label="Password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />

        <div className="auth-page-links">
          <Link to="/forgot-password">Forgot your password?</Link>
        </div>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting ? <span className="spinner" aria-hidden="true" /> : null}
            {isSubmitting ? 'Logging in…' : 'Log in'}
          </button>
        </div>
      </form>

      <p className="auth-switch">
        New to Diaspora KE? <Link to="/register">Create an account</Link>
      </p>
    </AuthLayout>
  );
}
