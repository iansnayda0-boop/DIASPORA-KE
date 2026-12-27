import { useState } from 'react';
import Alert from '../../../components/feedback/Alert';
import type { OwnProfile, ProfileVisibility } from '../../../types';
import { updateMyPrivacy } from '../services/profileService';
import '../../../styles/profile.css';
import '../../../styles/forms.css';

interface Props {
  profile: OwnProfile;
  onSaved: (profile: OwnProfile) => void;
}

const OPTIONS: { value: ProfileVisibility; title: string; description: string }[] = [
  {
    value: 'PUBLIC',
    title: 'Public',
    description: 'Anyone can open your profile, even without an account.',
  },
  {
    value: 'MEMBERS',
    title: 'Members only',
    description: 'Only signed-in Diaspora KE members can open your profile.',
  },
  {
    value: 'PRIVATE',
    title: 'Private',
    description: 'Only you can open your profile. Other members cannot see it.',
  },
];

export default function PrivacySettings({ profile, onSaved }: Props) {
  const [visibility, setVisibility] = useState<ProfileVisibility>(profile.profileVisibility);
  const [discoverable, setDiscoverable] = useState(profile.discoverable);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isPrivate = visibility === 'PRIVATE';

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const updated = await updateMyPrivacy({
        profileVisibility: visibility,
        discoverable: isPrivate ? false : discoverable,
      });
      onSaved(updated);
      setDiscoverable(updated.discoverable);
      setSaved(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Your settings could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="card form" onSubmit={handleSubmit}>
      <div>
        <h2 style={{ fontSize: '1.15rem', marginBottom: '0.25rem' }}>Who can see your profile</h2>
        <p className="field-hint">
          The server and the database enforce this choice. Hiding a field in the browser alone
          would not protect it.
        </p>
      </div>

      {saved ? (
        <Alert variant="success">
          <p>Your privacy settings were saved.</p>
        </Alert>
      ) : null}

      {error ? (
        <Alert variant="error">
          <p>{error}</p>
        </Alert>
      ) : null}

      <div className="field" role="radiogroup" aria-label="Profile visibility">
        {OPTIONS.map((option) => (
          <label key={option.value} className="privacy-option">
            <input
              type="radio"
              name="profileVisibility"
              value={option.value}
              checked={visibility === option.value}
              onChange={() => {
                setVisibility(option.value);
                setSaved(false);
              }}
            />
            <span>
              <strong>{option.title}</strong>
              <span>{option.description}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="field">
        <label className="checkbox-row" htmlFor="discoverable">
          <input
            id="discoverable"
            type="checkbox"
            checked={!isPrivate && discoverable}
            disabled={isPrivate}
            onChange={(event) => {
              setDiscoverable(event.target.checked);
              setSaved(false);
            }}
          />
          <span>
            Show me in people discovery
            <span className="field-hint" style={{ display: 'block' }}>
              {isPrivate
                ? 'A private profile never appears in discovery.'
                : 'Members can find you when they search your city or interests.'}
            </span>
          </span>
        </label>
      </div>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? <span className="spinner" aria-hidden="true" /> : null}
          {saving ? 'Saving…' : 'Save privacy settings'}
        </button>
      </div>
    </form>
  );
}
