import { Link } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import Alert from '../../../components/feedback/Alert';

export default function RestrictedAccount() {
  const { me, signOut } = useAuth();

  async function handleSignOut() {
    await signOut();
  }

  return (
    <section className="card empty-state" aria-labelledby="restricted-heading">
      <h1 id="restricted-heading">Account access is restricted</h1>
      <Alert variant="error">
        <p>
          {me?.user.restriction?.reason ??
            'Some account actions are unavailable. Contact Diaspora KE support if you believe this is a mistake.'}
        </p>
      </Alert>
      {me?.user.restriction?.expiresAt ? (
        <p>Restriction ends: {new Date(me.user.restriction.expiresAt).toLocaleString()}</p>
      ) : null}
      <div className="form-actions" style={{ justifyContent: 'center', marginTop: '1rem' }}>
        <Link className="btn btn-secondary" to="/forgot-password">
          Account recovery
        </Link>
        <button type="button" className="btn btn-primary" onClick={handleSignOut}>
          Log out
        </button>
      </div>
    </section>
  );
}
