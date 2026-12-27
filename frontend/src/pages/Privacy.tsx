import { Link } from 'react-router-dom';
import '../styles/home.css';

/**
 * Privacy notice for the current build. It lists the data the code really
 * stores, where it is stored and who can read it. A legal review is a separate
 * task before public launch.
 */
export default function Privacy() {
  return (
    <main id="main" className="container" style={{ padding: '3rem 1.25rem', maxWidth: 820 }}>
      <p className="eyebrow">Privacy Notice</p>
      <h1 style={{ fontSize: '1.9rem', marginTop: '0.25rem' }}>What we store about you</h1>
      <p className="muted">
        This page matches what the application does today. It is written for the academic project
        review. It is not legal advice.
      </p>

      <section className="card" style={{ marginTop: '1.5rem' }}>
        <h2>Data we store</h2>
        <ul>
          <li>Your email address and a password hash. The password itself is never stored in a readable form.</li>
          <li>Your full name, country and city of residence, username, occupation and short introduction.</li>
          <li>Your chosen interests, your profile picture and your privacy settings.</li>
          <li>The date your account was created and the date your profile was last changed.</li>
        </ul>

        <h2>Where it is stored</h2>
        <ul>
          <li>Account and profile data is stored in the project database, hosted by Supabase.</li>
          <li>Profile pictures are stored in a private storage bucket. Links to them expire after one hour.</li>
          <li>Your login session is kept in your own browser storage. We do not use advertising cookies.</li>
        </ul>

        <h2>Who can see your profile</h2>
        <ul>
          <li><strong>Public</strong>: anyone with the link can open your profile.</li>
          <li><strong>Members only</strong>: only signed-in members can open your profile.</li>
          <li><strong>Private</strong>: only you can open your profile. Other members cannot find it or read it.</li>
          <li>You can hide your profile from discovery at any time in your privacy settings.</li>
          <li>The profile visibility setting decides who reads your profile. It does not hide single fields.</li>
        </ul>

        <h2>Your choices</h2>
        <ul>
          <li>You can change or clear most profile fields at any time.</li>
          <li>You can remove your profile picture at any time. The file is deleted from storage.</li>
          <li>To delete your account and its data, contact the project team. Account deletion is not yet a button in the app.</li>
        </ul>

        <p className="form-note">
          Read the <Link to="/terms">Terms and Conditions</Link> for the rules of use.
        </p>
      </section>

      <Link to="/register" className="btn btn-secondary" style={{ marginTop: '1.25rem' }}>
        Back to create an account
      </Link>
    </main>
  );
}
