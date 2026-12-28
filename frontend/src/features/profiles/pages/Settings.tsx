import { Link } from 'react-router-dom';
import { BadgeCheck, Mail } from 'lucide-react';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { useAuth } from '../../../context/AuthContext';
import PrivacySettings from '../components/PrivacySettings';
import '../../../styles/profile.css';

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
              Role: {me?.user.roleName ?? me?.user.roleSlug ?? 'Not assigned'}
            </p>
          </div>

          <div className="profile-section">
            <h3>Notifications</h3>
            <p className="field-hint">Choose which updates reach you in the app and by email.</p>
            <Link to="/settings/notifications" className="btn btn-secondary" style={{ marginTop: '0.5rem' }}>
              Notification settings
            </Link>
          </div>

          <div className="profile-section">
            <h3>Roles</h3>
            <p className="field-hint">
              Role changes are managed by authorized administrators. You cannot grant yourself a
              role, and this page cannot change one.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
