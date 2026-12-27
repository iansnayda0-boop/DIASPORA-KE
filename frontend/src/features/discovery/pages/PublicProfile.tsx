import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Briefcase, CalendarDays, MapPin, ShieldCheck } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { formatMonthYear } from '../../../utils/formatDate';
import { getPersonProfile } from '../services/discoveryService';
import type { PersonProfile } from '../types';
import '../../../styles/discovery.css';

export default function PublicProfile() {
  const { id = '' } = useParams<{ id: string }>();
  const [profile, setProfile] = useState<PersonProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    getPersonProfile(id, controller.signal)
      .then((result) => {
        setProfile(result);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'This profile could not be loaded.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [id, retryKey]);

  if (loading) return <LoadingScreen message="Loading this profile…" />;

  if (error || !profile) {
    return (
      <section className="card empty-state-card">
        <h1>Profile not available</h1>
        <p>
          {error ??
            'This profile is private or does not exist. A private profile is never shown to other members.'}
        </p>
        <div className="form-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setRetryKey((key) => key + 1)}
          >
            Try again
          </button>
          <Link to="/discover" className="btn btn-secondary">
            Back to Discover People
          </Link>
        </div>
      </section>
    );
  }

  const name = profile.fullName ?? profile.username ?? 'Diaspora member';
  const location = [profile.cityOfResidence, profile.countryOfResidence].filter(Boolean).join(', ');

  return (
    <>
      <Link to="/discover" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to Discover People
      </Link>

      <div className="public-profile-layout">
        <section className="card public-profile-card">
          <div className="public-profile-head">
            <ProfileAvatar url={profile.avatarUrl} name={name} size="lg" />
            <div>
              <h1>{name}</h1>
              {profile.username ? <p className="person-handle">@{profile.username}</p> : null}
              <div className="profile-facts">
                {location ? (
                  <p className="person-meta">
                    <MapPin size={15} aria-hidden="true" />
                    <span>{location}</span>
                  </p>
                ) : null}
                {profile.occupation ? (
                  <p className="person-meta">
                    <Briefcase size={15} aria-hidden="true" />
                    <span>{profile.occupation}</span>
                  </p>
                ) : null}
                <p className="person-meta">
                  <CalendarDays size={15} aria-hidden="true" />
                  <span>Member since {formatMonthYear(profile.joinedAt)}</span>
                </p>
              </div>
            </div>
          </div>

          {profile.profileVisibility === 'MEMBERS' ? (
            <p className="visibility-note">
              <ShieldCheck size={15} aria-hidden="true" />
              This profile is visible to signed-in members only.
            </p>
          ) : profile.profileVisibility === 'PUBLIC' ? (
            <p className="visibility-note">
              <ShieldCheck size={15} aria-hidden="true" />
              This profile is public.
            </p>
          ) : null}

          {profile.bio ? (
            <div className="public-profile-section">
              <h2>About</h2>
              <p className="profile-bio-full">{profile.bio}</p>
            </div>
          ) : null}

          {profile.interests.length > 0 ? (
            <div className="public-profile-section">
              <h2>Interests</h2>
              <ul className="chip-list">
                {profile.interests.map((interest) => (
                  <li key={interest.id} className="chip">
                    {interest.name}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <aside className="card public-profile-side">
          <h2>Communities</h2>
          {profile.communities.length === 0 ? (
            <p className="field-hint">No public community memberships yet.</p>
          ) : (
            <ul className="side-community-list">
              {profile.communities.map((community) => (
                <li key={community.id}>
                  <Link to={`/communities/${community.id}`}>
                    <span className="side-community-name">{community.name}</span>
                    <span className="side-community-meta">
                      {community.memberCount}{' '}
                      {community.memberCount === 1 ? 'member' : 'members'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="field-hint" style={{ marginTop: '0.75rem' }}>
            Private communities are not shown here.
          </p>
        </aside>
      </div>

      {error ? (
        <Alert variant="error">
          <p>{error}</p>
        </Alert>
      ) : null}
    </>
  );
}
