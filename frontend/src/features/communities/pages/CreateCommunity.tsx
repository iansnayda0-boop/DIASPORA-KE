import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '../../../components/feedback/Alert';
import TextField from '../../../components/ui/TextField';
import { createCommunity, listCategories } from '../services/communityService';
import type { Category } from '../types';
import { communityFormSchema, type CommunityFormValues } from '../validation/communitySchemas';
import '../../../styles/forms.css';
import '../../../styles/communities.css';

export default function CreateCommunity() {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CommunityFormValues>({
    resolver: zodResolver(communityFormSchema),
    defaultValues: {
      name: '',
      description: '',
      country: '',
      city: '',
      category: '',
      visibility: 'PUBLIC',
      joinPolicy: 'OPEN',
    },
  });

  useEffect(() => {
    const controller = new AbortController();
    listCategories(controller.signal)
      .then(setCategories)
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setCategoriesError(
          caught instanceof Error ? caught.message : 'The category list could not be loaded.',
        );
      });
    return () => controller.abort();
  }, []);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const created = await createCommunity(values);
      // The creator is the owner, so the details page shows the owner actions.
      navigate(`/communities/${created.id}`, { replace: true });
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'The community could not be created.');
    }
  });

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Create a community</h1>
          <p>Bring Kenyans together around a place, a profession or a shared interest.</p>
        </div>
        <Link to="/communities" className="btn btn-secondary">
          Back to communities
        </Link>
      </div>

      <form className="form card" onSubmit={onSubmit} noValidate>
        {categoriesError ? (
          <Alert variant="error">
            <p>{categoriesError}</p>
          </Alert>
        ) : null}
        {formError ? (
          <Alert variant="error">
            <p>{formError}</p>
          </Alert>
        ) : null}

        <TextField
          label="Community name"
          placeholder="Kenyans in Germany"
          error={errors.name?.message}
          {...register('name')}
        />

        <div className="field">
          <label className="field-label" htmlFor="new-community-description">
            Description
          </label>
          <textarea
            id="new-community-description"
            className="textarea"
            maxLength={2000}
            placeholder="Who is this community for, and what will members do together?"
            aria-invalid={errors.description ? true : undefined}
            {...register('description')}
          />
          {errors.description ? (
            <p className="field-error" role="alert">
              {errors.description.message}
            </p>
          ) : (
            <p className="field-hint">At least 10 characters, up to 2000.</p>
          )}
        </div>

        <div className="form-row">
          <TextField
            label="Country"
            placeholder="Germany"
            error={errors.country?.message}
            {...register('country')}
          />
          <TextField
            label="City"
            placeholder="Berlin"
            error={errors.city?.message}
            {...register('city')}
          />
        </div>

        <div className="form-row">
          <div className="field">
            <label className="field-label" htmlFor="new-community-category">
              Category
            </label>
            <select
              id="new-community-category"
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
            <label className="field-label" htmlFor="new-community-visibility">
              Visibility
            </label>
            <select id="new-community-visibility" className="select" {...register('visibility')}>
              <option value="PUBLIC">Public: listed in Communities</option>
              <option value="PRIVATE">Private: not listed</option>
            </select>
            <p className="field-hint">
              A private community is hidden from the list. Members reach it by a direct link.
            </p>
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="new-community-join-policy">
            Membership policy
          </label>
          <select id="new-community-join-policy" className="select" {...register('joinPolicy')}>
            <option value="OPEN">Open: members join at once</option>
            <option value="APPROVAL">Approval: an organiser decides</option>
          </select>
        </div>

        <p className="form-note">
          You become the owner. You can add a logo and a cover image after creation, and you can
          make another member an organiser or the owner later.
        </p>

        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting ? <span className="spinner" aria-hidden="true" /> : null}
            {isSubmitting ? 'Creating…' : 'Create community'}
          </button>
          <Link to="/communities" className="btn btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
