import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { useAuth } from '../../../context/AuthContext';
import type { Interest } from '../../../types';
import AvatarUploader from '../components/AvatarUploader';
import ProfileForm from '../components/ProfileForm';
import { listInterests } from '../services/profileService';
import '../../../styles/profile.css';

export default function EditProfile() {
  const { profile, profileLoading, setProfile } = useAuth();
  const [interests, setInterests] = useState<Interest[]>([]);
  const [interestsError, setInterestsError] = useState<string | null>(null);
  const [loadingInterests, setLoadingInterests] = useState(true);

  useEffect(() => {
    let active = true;
    listInterests()
      .then((list) => {
        if (active) setInterests(list);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setInterestsError(
          caught instanceof Error ? caught.message : 'The interest list could not be loaded.',
        );
      })
      .finally(() => {
        if (active) setLoadingInterests(false);
      });
    return () => {
      active = false;
    };
  }, []);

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

        {interestsError ? (
          <Alert variant="error">
            <p>{interestsError}</p>
          </Alert>
        ) : null}

        {loadingInterests ? (
          <LoadingScreen message="Loading interests…" />
        ) : (
          <ProfileForm profile={profile} interests={interests} onSaved={setProfile} />
        )}
      </div>
    </>
  );
}
