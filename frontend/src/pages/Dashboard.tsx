import { Link } from 'react-router-dom';
import { MapPin, ShieldCheck, UserRound } from 'lucide-react';
import Alert from '../components/feedback/Alert';
import LoadingScreen from '../components/feedback/LoadingScreen';
import { useAuth } from '../context/AuthContext';
import '../styles/dashboard.css';

export default function Dashboard() {
  const { user, me, profile, profileLoading } = useAuth();

  if (!profile && profileLoading) {
    return <LoadingScreen message="Loading your dashboard…" />;
  }

  const firstName = (profile?.fullName ?? me?.profile.fullName ?? '').split(' ')[0];
  const location = [profile?.cityOfResidence, profile?.countryOfResidence].filter(Boolean).join(', ');
  const incomplete = me?.profile.needsCompletion ?? true;

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{firstName ? `Welcome, ${firstName}` : 'Welcome back'}</h1>
          <p>Welcome to your Diaspora KE account.</p>
        </div>
        <Link to="/profile/edit" className="btn btn-primary">
          Edit profile
        </Link>
      </div>

      {incomplete ? (
        <Alert variant="info">
          <p>
            Finish your profile so members can find you in the right place.{' '}
            <Link to="/profile/edit">Add your name, city and interests</Link>
          </p>
        </Alert>
      ) : null}

      <div className="dashboard-grid" style={{ marginTop: '1.25rem' }}>
        <article className="card stat-card">
          <h2>Account</h2>
          <p style={{ fontSize: '1rem', wordBreak: 'break-word' }}>{user?.email}</p>
          <small>
            {me?.user.roleName
              ? `Role: ${me.user.roleName}`
              : me?.user.roleSlug
                ? `Role: ${me.user.roleSlug}`
                : me?.user.role
                  ? `Role: ${me.user.role}`
                  : 'Role not assigned'}
          </small>
        </article>

        <article className="card stat-card">
          <h2>Location</h2>
          <p style={{ fontSize: '1.05rem' }}>
            <MapPin size={16} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 4 }} />
            {location || 'Not set'}
          </p>
          <small>Country and city only</small>
        </article>

        <article className="card stat-card">
          <h2>Interests</h2>
          {profile?.interests.length ? (
            <ul className="dashboard-interest-list" aria-label="Chosen interests">
              {profile.interests.map((interest) => (
                <li key={interest.id} className="chip">
                  {interest.name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="dashboard-interest-empty">No interests added</p>
          )}
          <small>
            <Link to="/profile/edit">Add or update interests</Link>
          </small>
        </article>

        <article className="card stat-card">
          <h2>Privacy</h2>
          <p style={{ fontSize: '1.05rem' }}>
            <ShieldCheck size={16} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 4 }} />
            {profile?.profileVisibility ?? 'Unknown'}
          </p>
          <small>
            <Link to="/settings">Change who can see your profile</Link>
          </small>
        </article>
      </div>

      <section className="card" style={{ marginTop: '1.25rem' }}>
        <h2 style={{ fontSize: '1.15rem' }}>
          <UserRound size={17} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 6 }} />
          Find your community
        </h2>
        <p className="field-hint" style={{ marginBottom: '0.75rem' }}>
          Search for Kenyans near you, join a community, or start your own.
        </p>
        <div className="form-actions">
          <Link to="/discover" className="btn btn-primary">
            Discover people
          </Link>
          <Link to="/communities" className="btn btn-secondary">
            Browse communities
          </Link>
          <Link to="/profile" className="btn btn-secondary">
            View my profile
          </Link>
        </div>
        <p className="field-hint" style={{ marginTop: '0.9rem' }}>
          Events and messaging arrive in later phases. Nothing here is simulated.
        </p>
      </section>
    </>
  );
}
