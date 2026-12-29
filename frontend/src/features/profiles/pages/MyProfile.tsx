import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, ListChecks, Pencil, ShieldCheck } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { useAuth } from '../../../context/AuthContext';
import ProfileCard from '../components/ProfileCard';
import '../../../styles/profile.css';

export default function MyProfile() {
  const { profile, profileLoading, error, refreshAccount, signOut } = useAuth();
  const navigate = useNavigate();
  const [retrying, setRetrying] = useState(false);

  async function handleSignOut() {
    await signOut();
    navigate('/login', { replace: true });
  }

  async function handleRetry() {
    setRetrying(true);
    try {
      await refreshAccount();
    } finally {
      setRetrying(false);
    }
  }

  if (!profile && profileLoading) {
    return <LoadingScreen message="Loading your profile…" />;
  }

  if (!profile) {
    return (
      <section className="card empty-state">
        <h2>Your profile could not be loaded</h2>
        <p>{error ?? 'The server did not return your profile.'}</p>
        <button type="button" className="btn btn-secondary" onClick={handleRetry} disabled={retrying}>
          {retrying ? <span className="spinner spinner-dark" aria-hidden="true" /> : null}
          {retrying ? 'Trying again…' : 'Try again'}
        </button>
      </section>
    );
  }

  const incomplete = !profile.fullName || !profile.countryOfResidence || !profile.cityOfResidence;

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>My profile</h1>
          <p>This is how your profile appears to the members who may see it.</p>
        </div>
        <div className="form-actions">
          <Link to="/profile/edit" className="btn btn-primary">
            <Pencil size={16} aria-hidden="true" />
            Edit profile
          </Link>
          <Link to="/profile/edit#my-interests" className="btn btn-secondary">
            <ListChecks size={16} aria-hidden="true" />
            My Interests
          </Link>
          <Link to="/settings" className="btn btn-secondary">
            <ShieldCheck size={16} aria-hidden="true" />
            Privacy
          </Link>
          <button type="button" className="btn btn-secondary" onClick={handleSignOut}>
            <LogOut size={16} aria-hidden="true" />
            Log out
          </button>
        </div>
      </div>

      {error ? (
        <Alert variant="error">
          <p>{error}</p>
        </Alert>
      ) : null}

      {incomplete ? (
        <Alert variant="info">
          <p>
            Your profile is missing a name, country or city. Complete it so members can find you in
            the right place. <Link to="/profile/edit">Complete your profile</Link>
          </p>
        </Alert>
      ) : null}

      <section className="card profile-completion" aria-labelledby="profile-completion-heading">
        <div className="profile-completion-heading">
          <h2 id="profile-completion-heading">Profile completion</h2>
          <strong>{profile.completion.percentage}%</strong>
        </div>
        <progress
          className="profile-completion-progress"
          max={100}
          value={profile.completion.percentage}
          aria-label={`Profile ${profile.completion.percentage}% complete`}
        />
        {profile.completion.nextSteps.length > 0 ? (
          <>
            <p className="muted">Suggested next steps</p>
            <ul className="profile-completion-steps">
              {profile.completion.nextSteps.slice(0, 3).map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
            <Link to="/profile/edit" className="btn btn-secondary">
              Complete your profile
            </Link>
          </>
        ) : (
          <p className="muted">Your profile has all the details that help members connect with you.</p>
        )}
      </section>

      <div style={{ marginTop: '1.25rem' }}>
        <ProfileCard profile={profile} />
      </div>
    </>
  );
}
