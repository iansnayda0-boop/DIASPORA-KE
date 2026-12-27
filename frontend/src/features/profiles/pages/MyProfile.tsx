import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, ShieldCheck } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { useAuth } from '../../../context/AuthContext';
import ProfileCard from '../components/ProfileCard';
import '../../../styles/profile.css';

export default function MyProfile() {
  const { profile, profileLoading, error, refreshAccount } = useAuth();
  const [retrying, setRetrying] = useState(false);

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
          <Link to="/settings" className="btn btn-secondary">
            <ShieldCheck size={16} aria-hidden="true" />
            Privacy
          </Link>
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

      <div style={{ marginTop: '1.25rem' }}>
        <ProfileCard profile={profile} />
      </div>
    </>
  );
}
