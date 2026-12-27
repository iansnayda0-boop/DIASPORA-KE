import { Link } from 'react-router-dom';
import '../styles/home.css';

/**
 * Plain-language terms for the current build. It describes only what the app
 * does today. A legal review is a separate task before public launch.
 */
export default function Terms() {
  return (
    <main id="main" className="container" style={{ padding: '3rem 1.25rem', maxWidth: 820 }}>
      <p className="eyebrow">Terms and Conditions</p>
      <h1 style={{ fontSize: '1.9rem', marginTop: '0.25rem' }}>Using Diaspora KE</h1>
      <p className="muted">
        This page explains the rules for this project. It is written for the academic project
        review. It is not legal advice.
      </p>

      <section className="card" style={{ marginTop: '1.5rem' }}>
        <h2>Your account</h2>
        <ul>
          <li>You must use a real email address that you control.</li>
          <li>You must keep your password private. Do not share your account.</li>
          <li>You must be old enough to agree to these terms where you live.</li>
        </ul>

        <h2>What you may post</h2>
        <ul>
          <li>Your name, country and city of residence, occupation, a short introduction, your interests and a profile picture.</li>
          <li>Do not share your street address, phone number, bank details or anyone else's private information.</li>
          <li>Do not post content that is abusive, hateful, deceptive or unlawful.</li>
        </ul>

        <h2>How the service is provided</h2>
        <ul>
          <li>Diaspora KE is a student project. It is offered as it is, with no guarantee that it is free from faults.</li>
          <li>Features described on the home page arrive when they are built. We do not simulate features that do not exist.</li>
          <li>We may remove an account that breaks these terms.</li>
        </ul>

        <h2>Report a problem</h2>
        <p>
          Report unsafe content or behaviour to the project team. Email verification shows that
          you control an address. It does not prove your identity or your nationality.
        </p>

        <p className="form-note">
          Read the <Link to="/privacy">Privacy Notice</Link> to see what data we store and who
          can see it.
        </p>
      </section>

      <Link to="/register" className="btn btn-secondary" style={{ marginTop: '1.25rem' }}>
        Back to create an account
      </Link>
    </main>
  );
}
