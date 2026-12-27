import { Link } from 'react-router-dom';
import { BadgeCheck, Mail } from 'lucide-react';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { useAuth } from '../../../context/AuthContext';
import PrivacySettings from '../components/PrivacySettings';
import '../../../styles/profile.css';

const ROLE_LABEL: Record<string, string> = {
  VISITOR: 'Visitor',
  DIASPORA_MEMBER: 'Diaspora member',
  COMMUNITY_ORGANISER: 'Community organiser',
  MODERATOR: 'Moderator',
  ADMINISTRATOR: 'Administrator',
};

export default function Settings() {
  const { profile, profileLoading, me, setProfile, emailVerified } = useAuth();

  if (!profile && profileLoading) {
    return <LoadingScreen message="Loading your settings…" />;
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Privacy and account</h1>
          <p>Control who can see your profile, and review your account details.</p>
        </div>
      </div>

      <div className="profile-grid">
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          {profile ? (
            <PrivacySettings profile={profile} onSaved={setProfile} />
          ) : (
            <section className="card empty-state">
              <h2>Your profile is not available</h2>
              <p>Open your profile once, then come back to change your privacy settings.</p>
              <Link to="/profile" className="btn btn-secondary">
                Go to my profile
              </Link>
            </section>
          )}
        </div>

        <aside className="card" aria-labelledby="account-heading">
          <h2 id="account-heading" style={{ fontSize: '1.15rem' }}>
            Account
          </h2>

          <div className="profile-section" style={{ marginTop: '0.75rem', paddingTop: 0, borderTop: 'none' }}>
            <p className="profile-meta">
              <Mail size={15} aria-hidden="true" />
              {me?.user.email ?? 'No email on this account'}
            </p>
            <p className="profile-meta" style={{ marginTop: '0.5rem' }}>
              <BadgeCheck size={15} aria-hidden="true" />
              {emailVerified ? 'Email verified' : 'Email not verified yet'}
            </p>
            <p className="profile-meta" style={{ marginTop: '0.5rem' }}>
              Role: {me?.user.role ? ROLE_LABEL[me.user.role] ?? me.user.role : 'Not assigned'}
            </p>
          </div>

          <div className="profile-section">
            <h3>Roles</h3>
            <p className="field-hint">
              Roles are set by the team in the database. You cannot grant yourself a role, and this
              page cannot change one.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
