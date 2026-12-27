import { useEffect, useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import type { CommunitySummary } from '../types';
import {
  IMAGE_RULES,
  removeCommunityImage,
  uploadCommunityImage,
  validateCommunityImage,
} from '../services/communityService';
import CommunityAvatar from './CommunityAvatar';
import '../../../styles/communities.css';

interface Props {
  community: CommunitySummary;
  kind: 'avatar' | 'cover';
  onSaved: (community: CommunitySummary) => void;
}

/** Upload, replace and remove one community image. The server checks the role. */
export default function CommunityImageUploader({ community, kind, onSaved }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const label = kind === 'avatar' ? 'Community logo' : 'Cover image';
  const limitMb = Math.round(IMAGE_RULES[kind].maxBytes / (1024 * 1024));
  const currentUrl = kind === 'avatar' ? community.avatarUrl : community.coverUrl;

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function handlePick(event: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    setNotice(null);
    const picked = event.target.files?.[0];
    if (!picked) return;

    const problem = validateCommunityImage(kind, picked);
    if (problem) {
      setError(problem);
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    setFile(picked);
  }

  async function handleUpload() {
    if (!file) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const updated = await uploadCommunityImage(community.id, kind, file);
      onSaved(updated);
      setFile(null);
      setNotice(`${label} updated.`);
      if (inputRef.current) inputRef.current.value = '';
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The image could not be uploaded.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const updated = await removeCommunityImage(community.id, kind);
      onSaved(updated);
      setNotice(`${label} removed.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The image could not be removed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="community-image-editor" aria-label={label}>
      <h3>{label}</h3>
      <p className="field-hint">
        JPEG, PNG or WebP, up to {limitMb} MB. Only community members can load this image.
      </p>

      {error ? (
        <Alert variant="error">
          <p>{error}</p>
        </Alert>
      ) : null}
      {notice ? (
        <Alert variant="success">
          <p>{notice}</p>
        </Alert>
      ) : null}

      <div className="community-image-preview">
        {kind === 'avatar' ? (
          <CommunityAvatar
            url={preview ?? community.avatarUrl}
            name={community.name}
            size="lg"
          />
        ) : preview || currentUrl ? (
          <img
            className="community-cover-preview"
            src={(preview ?? currentUrl) as string}
            alt={`${community.name} cover image`}
          />
        ) : (
          <div className="community-cover-preview is-empty">No cover image yet</div>
        )}
      </div>

      <input
        ref={inputRef}
        id={`community-image-${kind}`}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handlePick}
        className="visually-hidden"
      />

      <div className="form-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
        >
          <Upload size={16} aria-hidden="true" />
          Choose image
        </button>
        {file ? (
          <button type="button" className="btn btn-primary" onClick={handleUpload} disabled={busy}>
            {busy ? <span className="spinner" aria-hidden="true" /> : null}
            {busy ? 'Uploading…' : 'Upload image'}
          </button>
        ) : null}
        {currentUrl ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleRemove}
            disabled={busy}
          >
            <Trash2 size={16} aria-hidden="true" />
            Remove
          </button>
        ) : null}
      </div>
    </section>
  );
}
