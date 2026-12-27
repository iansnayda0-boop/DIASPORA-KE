import type { ReactNode } from 'react';
import { Briefcase, CalendarDays, MapPin, UserRound } from 'lucide-react';
import type { OwnProfile } from '../../../types';
import ProfileAvatar from './ProfileAvatar';
import '../../../styles/profile.css';

interface Props {
  profile: OwnProfile;
  actions?: ReactNode;
}

const VISIBILITY_LABEL = {
  PUBLIC: 'Public profile',
  MEMBERS: 'Members only',
  PRIVATE: 'Private profile',
} as const;

export default function ProfileCard({ profile, actions }: Props) {
  const location = [profile.cityOfResidence, profile.countryOfResidence].filter(Boolean).join(', ');
  const joined = new Date(profile.createdAt).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  return (
    <article className="card">
      <div className="profile-header">
        <ProfileAvatar url={profile.avatarUrl} name={profile.fullName} size="lg" />
        <div className="profile-identity">
          <h2>{profile.fullName ?? 'Your name is not set yet'}</h2>
          {profile.username ? <p>@{profile.username}</p> : null}
          <div className="profile-meta" style={{ marginTop: '0.35rem' }}>
            <MapPin size={15} aria-hidden="true" />
            {location || 'Add your city and country'}
          </div>
        </div>
        <div style={{ marginLeft: 'auto' }}>{actions}</div>
      </div>

      <div className="profile-section">
        <h3>About</h3>
        <p>{profile.bio ?? 'You have not added a short introduction yet.'}</p>
      </div>

      <div className="profile-section">
        <h3>Occupation</h3>
        <p style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
          <Briefcase size={15} aria-hidden="true" />
          {profile.occupation ?? 'Not added'}
        </p>
      </div>

      <div className="profile-section">
        <h3>Interests</h3>
        {profile.interests.length > 0 ? (
          <ul className="chip-list">
            {profile.interests.map((interest) => (
              <li key={interest.id} className="chip">
                {interest.name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No interests selected yet.</p>
        )}
      </div>

      <div className="profile-section" style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <span
          className={`badge ${
            profile.profileVisibility === 'PUBLIC'
              ? 'badge-public'
              : profile.profileVisibility === 'PRIVATE'
                ? 'badge-private'
                : ''
          }`}
        >
          <UserRound size={13} aria-hidden="true" />
          {VISIBILITY_LABEL[profile.profileVisibility]}
        </span>
        <span className="badge">
          <CalendarDays size={13} aria-hidden="true" />
          Joined {joined}
        </span>
        <span className="badge">
          {profile.discoverable ? 'Visible in discovery' : 'Hidden from discovery'}
        </span>
      </div>
    </article>
  );
}
