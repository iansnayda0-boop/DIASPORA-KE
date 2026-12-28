import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '../../../components/feedback/Alert';
import TextField from '../../../components/ui/TextField';
import { listCategories, updateCommunity } from '../services/communityService';
import type { Category, CommunitySummary } from '../types';
import {
  communityFormSchema,
  type CommunityFormValues,
} from '../validation/communitySchemas';
import CommunityImageUploader from './CommunityImageUploader';
import '../../../styles/forms.css';
import '../../../styles/communities.css';

interface Props {
  community: CommunitySummary;
  onSaved: (community: CommunitySummary) => void;
}

/** Edit form for owners and organisers. The API checks the role again. */
export default function CommunitySettings({ community, onSaved }: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CommunityFormValues>({
    resolver: zodResolver(communityFormSchema),
    defaultValues: {
      name: community.name,
      description: community.description,
      country: community.country ?? '',
      city: community.city ?? '',
      category: community.category.slug,
      visibility: community.visibility,
      joinPolicy: community.joinPolicy,
    },
  });

  useEffect(() => {
    const controller = new AbortController();
    listCategories(controller.signal)
      .then(setCategories)
      .catch(() => setCategories([]));
    return () => controller.abort();
  }, []);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setSaved(false);
    try {
      const updated = await updateCommunity(community.id, values);
      onSaved(updated);
      setSaved(true);
      reset(values);
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'The community could not be saved.');
    }
  });

  return (
    <div className="community-settings">
      <form className="form card" onSubmit={onSubmit} noValidate>
        <h2 style={{ fontSize: '1.15rem' }}>Community details</h2>

        {saved && !isDirty ? (
          <Alert variant="success">
            <p>Your changes were saved.</p>
          </Alert>
        ) : null}
        {formError ? (
          <Alert variant="error">
            <p>{formError}</p>
          </Alert>
        ) : null}

        <TextField label="Community name" error={errors.name?.message} {...register('name')} />

        <div className="field">
          <label className="field-label" htmlFor="community-description">
            Description
          </label>
          <textarea
            id="community-description"
            className="textarea"
            maxLength={2000}
            aria-invalid={errors.description ? true : undefined}
            {...register('description')}
          />
          {errors.description ? (
            <p className="field-error" role="alert">
              {errors.description.message}
            </p>
          ) : (
            <p className="field-hint">Up to 2000 characters.</p>
          )}
        </div>

        <div className="form-row">
          <TextField label="Country" error={errors.country?.message} {...register('country')} />
          <TextField label="City" error={errors.city?.message} {...register('city')} />
        </div>

        <div className="form-row">
          <div className="field">
            <label className="field-label" htmlFor="community-category">
              Category
            </label>
            <select
              id="community-category"
              className="select"
              aria-invalid={errors.category ? true : undefined}
              {...register('category')}
            >
              <option value="">Choose a category</option>
              {categories.map((category) => (
                <option key={category.slug} value={category.slug}>
                  {category.name}
                </option>
              ))}
            </select>
            {errors.category ? (
              <p className="field-error" role="alert">
                {errors.category.message}
              </p>
            ) : null}
          </div>

          <div className="field">
            <label className="field-label" htmlFor="community-visibility">
              Visibility
            </label>
            <select id="community-visibility" className="select" {...register('visibility')}>
              <option value="PUBLIC">Public: listed in Communities</option>
              <option value="PRIVATE">Private: not listed, members only content</option>
            </select>
            <p className="field-hint">
              A private community is not listed. Its member list and images need membership.
            </p>
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="community-join-policy">
            Membership policy
          </label>
          <select id="community-join-policy" className="select" {...register('joinPolicy')}>
            <option value="OPEN">Open: members join at once</option>
            <option value="APPROVAL">Approval: an organiser decides</option>
          </select>
        </div>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting ? <span className="spinner" aria-hidden="true" /> : null}
            {isSubmitting ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>

      <section className="card" aria-labelledby="community-images-heading">
        <h2 id="community-images-heading" style={{ fontSize: '1.15rem' }}>
          Images
        </h2>
        <CommunityImageUploader community={community} kind="avatar" onSaved={onSaved} />
        <CommunityImageUploader community={community} kind="cover" onSaved={onSaved} />
      </section>
    </div>
  );
}
