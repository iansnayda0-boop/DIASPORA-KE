import { useState } from 'react';
import Alert from '../../../components/feedback/Alert';
import type { OwnProfile, ProfileVisibility, UpdatePrivacyInput } from '../../../types';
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
    title: 'Private (hidden from discovery)',
    description: 'Only you can open your profile. Other members cannot find or see it.',
  },
];

interface FlagSetting {
  key:
    | 'showCountry'
    | 'showCity'
    | 'showInterests'
    | 'showProfessionalInfo'
    | 'showActivityStatus'
    | 'allowConnectionRequests'
    | 'locationDiscovery';
  label: string;
  hint: string;
}

const SETTINGS: FlagSetting[] = [
  { key: 'showCountry', label: 'Show my country', hint: 'Show your country of residence on your card and profile.' },
  { key: 'showCity', label: 'Show my city', hint: 'Show your city on your card and profile.' },
  { key: 'showInterests', label: 'Show my interests', hint: 'Show your selected interests to other members.' },
  { key: 'showProfessionalInfo', label: 'Show professional information', hint: 'Show your occupation, languages and skills.' },
  { key: 'showActivityStatus', label: 'Show recent activity', hint: 'Let members see that you were recently active.' },
  { key: 'allowConnectionRequests', label: 'Allow connection requests', hint: 'Other members can send you a connection request.' },
  { key: 'locationDiscovery', label: 'Kenyans Near Me', hint: 'Include me in near-me discovery using only my city and country. Precise device location is never used.' },
];

export default function PrivacySettings({ profile, onSaved }: Props) {
  const [visibility, setVisibility] = useState<ProfileVisibility>(profile.profileVisibility);
  const [discoverable, setDiscoverable] = useState(profile.discoverable);
  const [flags, setFlags] = useState<Record<FlagSetting['key'], boolean>>({
    showCountry: profile.showCountry,
    showCity: profile.showCity,
    showInterests: profile.showInterests,
    showProfessionalInfo: profile.showProfessionalInfo,
    showActivityStatus: profile.showActivityStatus,
    allowConnectionRequests: profile.allowConnectionRequests,
    locationDiscovery: profile.locationDiscovery,
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isPrivate = visibility === 'PRIVATE';
  const discoveryOff = isPrivate || !discoverable;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const input: UpdatePrivacyInput = {
        profileVisibility: visibility,
        discoverable: discoveryOff ? false : discoverable,
        ...flags,
      };
      const updated = await updateMyPrivacy(input);
      onSaved(updated);
      setDiscoverable(updated.discoverable);
      setFlags({
        showCountry: updated.showCountry,
        showCity: updated.showCity,
        showInterests: updated.showInterests,
        showProfessionalInfo: updated.showProfessionalInfo,
        showActivityStatus: updated.showActivityStatus,
        allowConnectionRequests: updated.allowConnectionRequests,
        locationDiscovery: updated.locationDiscovery,
      });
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
        <h2 style={{ fontSize: '1.15rem', marginBottom: '0.25rem' }}>Discovery and privacy</h2>
        <p className="field-hint">
          The server and the database enforce these choices, including when someone calls the API directly.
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
                : 'Members can find you when they search by name, country, city, interests or skills.'}
            </span>
          </span>
        </label>
      </div>

      <fieldset className="notification-fieldset" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field-label">What members can see and do</legend>
        <div style={{ display: 'grid', gap: '0.7rem' }}>
          {SETTINGS.map((item) => {
            const disabled =
              item.key === 'locationDiscovery'
                ? discoveryOff
                : false;
            return (
              <label key={item.key} className="checkbox-row" htmlFor={`privacy-${item.key}`}>
                <input
                  id={`privacy-${item.key}`}
                  type="checkbox"
                  checked={disabled ? false : flags[item.key]}
                  disabled={disabled}
                  onChange={(event) => {
                    setFlags((current) => ({ ...current, [item.key]: event.target.checked }));
                    setSaved(false);
                  }}
                />
                <span>
                  <strong>{item.label}</strong>
                  <span className="field-hint" style={{ display: 'block' }}>
                    {disabled && item.key === 'locationDiscovery'
                      ? 'Turn on discovery in a non-private profile first.'
                      : item.hint}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? <span className="spinner" aria-hidden="true" /> : null}
          {saving ? 'Saving…' : 'Save privacy settings'}
        </button>
      </div>
    </form>
  );
}
