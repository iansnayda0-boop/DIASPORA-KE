import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, Briefcase, CalendarDays, Flag, MapPin, MessageSquare, ShieldBan, ShieldCheck } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import { formatMonthYear } from '../../../utils/formatDate';
import { getPersonProfile } from '../services/discoveryService';
import type { PersonProfile } from '../types';
import ConnectionButton from '../components/ConnectionButton';
import BlockUserDialog from '../../safety/components/BlockUserDialog';
import ReportDialog from '../../safety/components/ReportDialog';
import { startConversation } from '../../messaging/services/messagingService';
import '../../../styles/phase6.css';
import '../../../styles/discovery.css';

export default function PublicProfile() {
  const { id = '' } = useParams<{ id: string }>();
  const [profile, setProfile] = useState<PersonProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [blockOpen, setBlockOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [starting, setStarting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const navigate = useNavigate();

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
          <button type="button" className="btn btn-primary" onClick={() => setRetryKey((key) => key + 1)}>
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
              <h1>
                {name}
                {profile.isVerified ? (
                  <span className="verified-badge" title="Verified member">
                    <BadgeCheck size={20} aria-label="Verified member" />
                  </span>
                ) : null}
              </h1>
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

          {actionError && <Alert variant="error">{actionError}</Alert>}
          {blocked ? (
            <Alert variant="info">You blocked this member. Unblock them on the Blocked members page.</Alert>
          ) : (
            <div className="phase6-head-actions">
              <ConnectionButton
                userId={profile.userId}
                displayName={name}
                connection={profile.connection}
                allowConnectionRequests={profile.allowConnectionRequests}
                onChanged={(connection) => setProfile((current) => (current ? { ...current, connection } : current))}
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={starting}
                onClick={async () => {
                  setStarting(true);
                  setActionError(null);
                  try {
                    const conversation = await startConversation(profile.userId);
                    navigate(`/messages/${conversation.id}`);
                    } catch (caught) {
                      setActionError(caught instanceof Error ? caught.message : 'A conversation could not be started.');
                    } finally {
                      setStarting(false);
                    }
                  }}
                >
                  <MessageSquare size={16} aria-hidden="true" />
                  {starting ? 'Opening…' : 'Send a message'}
                </button>
              <button type="button" className="btn btn-secondary" onClick={() => setBlockOpen(true)}>
                <ShieldBan size={16} aria-hidden="true" /> Block
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setReportOpen(true)}>
                <Flag size={16} aria-hidden="true" /> Report
              </button>
            </div>
          )}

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

          {profile.languages.length > 0 || profile.skills.length > 0 ? (
            <div className="public-profile-section">
              <h2>Professional information</h2>
              {profile.languages.length > 0 ? (
                <p><strong>Languages:</strong> {profile.languages.join(', ')}</p>
              ) : null}
              {profile.skills.length > 0 ? (
                <p><strong>Skills:</strong> {profile.skills.join(', ')}</p>
              ) : null}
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
                      {community.memberCount} {community.memberCount === 1 ? 'member' : 'members'}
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

      {blockOpen && (
        <BlockUserDialog
          userId={profile.userId}
          displayName={name}
          onClose={() => setBlockOpen(false)}
          onBlocked={() => setBlocked(true)}
        />
      )}
      {reportOpen && (
        <ReportDialog
          targetType="USER"
          targetId={profile.userId}
          targetLabel={name}
          onClose={() => setReportOpen(false)}
        />
      )}
    </>
  );
}
