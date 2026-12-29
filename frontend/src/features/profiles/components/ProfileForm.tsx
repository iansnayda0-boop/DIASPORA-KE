import { useEffect, useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '../../../components/feedback/Alert';
import TextField from '../../../components/ui/TextField';
import { ApiError } from '../../../services/api';
import type { OwnProfile, UpdateProfileInput } from '../../../types';
import { updateMyProfile } from '../services/profileService';
import { profileFormSchema, type ProfileFormValues } from '../validation/profileSchemas';
import '../../../styles/forms.css';
import '../../../styles/profile.css';

interface Props {
  profile: OwnProfile;
  onSaved: (profile: OwnProfile) => void;
}

/** Maps server-side field errors back onto the form. */
function fieldErrorsFrom(caught: unknown): { field: string; message: string }[] {
  if (caught instanceof ApiError && Array.isArray(caught.details)) {
    return (caught.details as { field?: unknown; message?: unknown }[])
      .filter((item) => typeof item.field === 'string' && typeof item.message === 'string')
      .map((item) => ({ field: item.field as string, message: item.message as string }));
  }
  return [];
}

export default function ProfileForm({ profile, onSaved }: Props) {
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      fullName: profile.fullName ?? '',
      username: profile.username ?? '',
      countryOfResidence: profile.countryOfResidence ?? '',
      cityOfResidence: profile.cityOfResidence ?? '',
      occupation: profile.occupation ?? '',
      bio: profile.bio ?? '',
      languages: (profile.languages ?? []).join(', '),
      skills: (profile.skills ?? []).join(', '),
    },
  });

  useEffect(() => {
    if (!isDirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [isDirty]);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setSaved(false);

    const input: UpdateProfileInput = {
      fullName: values.fullName,
      username: values.username.trim() === '' ? null : values.username,
      countryOfResidence: values.countryOfResidence,
      cityOfResidence: values.cityOfResidence,
      occupation: values.occupation.trim() === '' ? null : values.occupation,
      bio: values.bio.trim() === '' ? null : values.bio,
      languages: values.languages
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
      skills: values.skills
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    };

    try {
      const updated = await updateMyProfile(input);
      onSaved(updated);
      setSaved(true);
      reset({
        fullName: updated.fullName ?? '',
        username: updated.username ?? '',
        countryOfResidence: updated.countryOfResidence ?? '',
        cityOfResidence: updated.cityOfResidence ?? '',
        occupation: updated.occupation ?? '',
        bio: updated.bio ?? '',
        languages: (updated.languages ?? []).join(', '),
        skills: (updated.skills ?? []).join(', '),
      });
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'USERNAME_TAKEN') {
        setError('username', { message: caught.message });
        return;
      }
      for (const item of fieldErrorsFrom(caught)) {
        if (item.field in profileFormSchema.shape) {
          setError(item.field as keyof ProfileFormValues, { message: item.message });
        }
      }
      setFormError(caught instanceof Error ? caught.message : 'Your profile could not be saved.');
    }
  });

  return (
    <form className="form card" onSubmit={onSubmit} noValidate>
      <h2 style={{ fontSize: '1.15rem' }}>Profile details</h2>

      {saved && !isDirty ? (
        <Alert variant="success">
          <p>Your profile was saved.</p>
        </Alert>
      ) : null}

      {formError ? (
        <Alert variant="error">
          <p>{formError}</p>
        </Alert>
      ) : null}

      <TextField
        label="Full name"
        autoComplete="name"
        error={errors.fullName?.message}
        {...register('fullName')}
      />

      <TextField
        label="Username (optional)"
        autoComplete="username"
        placeholder="wanjiru_ke"
        hint="Your public handle. Use 3 to 30 lower-case letters, numbers or underscore."
        error={errors.username?.message}
        {...register('username')}
      />

      <div className="form-row">
        <TextField
          label="Country of residence"
          autoComplete="country-name"
          error={errors.countryOfResidence?.message}
          {...register('countryOfResidence')}
        />
        <TextField
          label="City of residence"
          autoComplete="address-level2"
          error={errors.cityOfResidence?.message}
          {...register('cityOfResidence')}
        />
      </div>

      <TextField
        label="Occupation (optional)"
        autoComplete="organization-title"
        placeholder="Nurse"
        error={errors.occupation?.message}
        {...register('occupation')}
      />

      <div className="form-row">
        <TextField
          label="Languages (optional)"
          placeholder="English, Swahili, French"
          hint="Separate languages with commas."
          error={errors.languages?.message}
          {...register('languages')}
        />
        <TextField
          label="Skills (optional)"
          placeholder="Nursing, Project management"
          hint="Separate skills with commas."
          error={errors.skills?.message}
          {...register('skills')}
        />
      </div>

      <div className="field">
        <label className="field-label" htmlFor="bio">
          Short introduction (optional)
        </label>
        <textarea
          id="bio"
          className="textarea"
          maxLength={500}
          placeholder="Where you are from, what you do, and what you hope to find here."
          aria-invalid={errors.bio ? true : undefined}
          {...register('bio')}
        />
        {errors.bio ? (
          <p className="field-error" role="alert">
            {errors.bio.message}
          </p>
        ) : (
          <p className="field-hint">Up to 500 characters.</p>
        )}
      </div>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
          {isSubmitting ? <span className="spinner" aria-hidden="true" /> : null}
          {isSubmitting ? 'Saving…' : 'Save changes'}
        </button>
        <Link
          to="/profile"
          className="btn btn-secondary"
          onClick={(event: MouseEvent<HTMLAnchorElement>) => {
            if (isDirty && !window.confirm('Discard your unsaved profile changes?')) {
              event.preventDefault();
            }
          }}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
