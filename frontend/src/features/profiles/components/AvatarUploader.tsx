import { useEffect, useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import { useAuth } from '../../../context/AuthContext';
import type { OwnProfile } from '../../../types';
import {
  removeAvatar,
  uploadAvatar,
  validateAvatarFile,
  AVATAR_MAX_BYTES,
} from '../services/profileService';
import ProfileAvatar from './ProfileAvatar';
import '../../../styles/profile.css';

interface Props {
  profile: OwnProfile;
  onSaved: (profile: OwnProfile) => void;
}

export default function AvatarUploader({ profile, onSaved }: Props) {
  const { user } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRemoval, setConfirmRemoval] = useState(false);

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
    setConfirmRemoval(false);
    const picked = event.target.files?.[0];
    if (!picked) return;

    const problem = validateAvatarFile(picked);
    if (problem) {
      setError(problem);
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    setFile(picked);
  }

  async function handleUpload() {
    if (!file || !user) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const updated = await uploadAvatar(user.id, file);
      onSaved(updated);
      setFile(null);
      setNotice('Your profile picture was updated.');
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
      const updated = await removeAvatar();
      onSaved(updated);
      setConfirmRemoval(false);
      setNotice('Your profile picture was removed.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The image could not be removed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="avatar-heading">
      <h2 id="avatar-heading" style={{ fontSize: '1.15rem' }}>
        Profile picture
      </h2>
      <p className="field-hint" style={{ marginBottom: '1rem' }}>
        JPEG, PNG or WebP, up to {Math.round(AVATAR_MAX_BYTES / (1024 * 1024))} MB. Only people who
        may see your profile can load the picture.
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

      <div className="avatar-editor" style={{ marginTop: error ? '1rem' : 0 }}>
        <ProfileAvatar url={preview ?? profile.avatarUrl} name={profile.fullName} size="lg" />

        <div className="avatar-editor-actions">
          <input
            ref={inputRef}
            id="avatar-file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handlePick}
            style={{ display: 'none' }}
          />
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
              {busy ? 'Uploading…' : 'Upload picture'}
            </button>
          ) : null}

          {profile.avatarUrl && !confirmRemoval ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setConfirmRemoval(true)}
              disabled={busy}
            >
              <Trash2 size={16} aria-hidden="true" />
              Remove
            </button>
          ) : null}
        </div>
      </div>

      {profile.avatarUrl && confirmRemoval ? (
        <div className="avatar-remove-confirmation" role="group" aria-labelledby="remove-avatar-label">
          <p id="remove-avatar-label">Remove your current profile picture? This cannot be undone.</p>
          <div className="avatar-editor-actions">
            <button type="button" className="btn btn-secondary" onClick={handleRemove} disabled={busy}>
              {busy ? 'Removing…' : 'Confirm removal'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setConfirmRemoval(false)}
              disabled={busy}
            >
              Keep picture
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
