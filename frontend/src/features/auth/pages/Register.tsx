import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import AuthLayout from '../../../layouts/AuthLayout';
import Alert from '../../../components/feedback/Alert';
import TextField from '../../../components/ui/TextField';
import PasswordInput from '../../../components/ui/PasswordInput';
import { signUpWithEmail } from '../services/authService';
import { registerSchema, type RegisterValues } from '../validation/authSchemas';

export default function Register() {
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
      countryOfResidence: '',
      cityOfResidence: '',
      acceptTerms: false,
      acceptPrivacy: false,
    },
  });

  const password = watch('password');

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const result = await signUpWithEmail(values);

      if (result.needsEmailVerification) {
        navigate('/verify-email', {
          replace: true,
          state: { email: values.email.trim(), justRegistered: true },
        });
        return;
      }

      // Email confirmation is turned off in the Supabase project.
      navigate('/dashboard', { replace: true });
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Registration failed. Please try again.');
    }
  });

  return (
    <AuthLayout
      wide
      title="Create your account"
      subtitle="Join Kenyans who are building community where they live now."
    >
      {formError ? (
        <Alert variant="error">
          <p>{formError}</p>
        </Alert>
      ) : null}

      <form className="form" onSubmit={onSubmit} noValidate>
        <TextField
          label="Full name"
          autoComplete="name"
          placeholder="Wanjiru Kamau"
          hint="This is the name other members see."
          error={errors.fullName?.message}
          {...register('fullName')}
        />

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
          autoComplete="new-password"
          showStrength
          value={password}
          error={errors.password?.message}
          {...register('password')}
        />

        <PasswordInput
          label="Confirm password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />

        <div className="form-row">
          <TextField
            label="Country of residence"
            autoComplete="country-name"
            placeholder="Canada"
            error={errors.countryOfResidence?.message}
            {...register('countryOfResidence')}
          />
          <TextField
            label="City of residence"
            autoComplete="address-level2"
            placeholder="Toronto"
            error={errors.cityOfResidence?.message}
            {...register('cityOfResidence')}
          />
        </div>
        <p className="field-hint">
          We ask for country and city only. Never share your street address here.
        </p>

        <div className="field">
          <label className="checkbox-row" htmlFor="acceptTerms">
            <input
              id="acceptTerms"
              type="checkbox"
              aria-invalid={errors.acceptTerms ? true : undefined}
              {...register('acceptTerms')}
            />
            <span>I accept the Terms and Conditions.</span>
          </label>
          <p className="field-hint">
            Read the <Link to="/terms">Terms and Conditions</Link>.
          </p>
          {errors.acceptTerms ? (
            <p className="field-error" role="alert">
              {errors.acceptTerms.message}
            </p>
          ) : null}

          <label className="checkbox-row" htmlFor="acceptPrivacy" style={{ marginTop: '0.5rem' }}>
            <input
              id="acceptPrivacy"
              type="checkbox"
              aria-invalid={errors.acceptPrivacy ? true : undefined}
              {...register('acceptPrivacy')}
            />
            <span>
              I accept the Privacy Notice, including how my profile information is shown.
            </span>
          </label>
          <p className="field-hint">
            Read the <Link to="/privacy">Privacy Notice</Link> to see what we store.
          </p>
          {errors.acceptPrivacy ? (
            <p className="field-error" role="alert">
              {errors.acceptPrivacy.message}
            </p>
          ) : null}
        </div>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting ? <span className="spinner" aria-hidden="true" /> : null}
            {isSubmitting ? 'Creating your account…' : 'Create account'}
          </button>
        </div>

        <p className="form-note">
          We will send a verification link to your email address. You must open it before you can
          log in.
        </p>
      </form>

      <p className="auth-switch">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </AuthLayout>
  );
}
