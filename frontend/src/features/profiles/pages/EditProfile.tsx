import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { useAuth } from '../../../context/AuthContext';
import AvatarUploader from '../components/AvatarUploader';
import InterestsManager from '../components/InterestsManager';
import ProfileForm from '../components/ProfileForm';
import '../../../styles/profile.css';

export default function EditProfile() {
  const { profile, profileLoading, setProfile } = useAuth();

  if (!profile && profileLoading) {
    return <LoadingScreen message="Loading your profile…" />;
  }

  if (!profile) {
    return (
      <section className="card empty-state">
        <h2>Your profile is not available</h2>
        <p>Go back to your profile and try again.</p>
        <Link to="/profile" className="btn btn-secondary">
          Back to profile
        </Link>
      </section>
    );
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <Link to="/profile" className="profile-meta" style={{ marginBottom: '0.5rem' }}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to my profile
          </Link>
          <h1>Edit profile</h1>
          <p>Keep your location at country and city level. Do not add a street address.</p>
        </div>
      </div>

      <div style={{ display: 'grid', gap: '1.25rem' }}>
        <AvatarUploader profile={profile} onSaved={setProfile} />
        <ProfileForm profile={profile} onSaved={setProfile} />
        <InterestsManager profile={profile} onSaved={setProfile} />
      </div>
    </>
  );
}
