import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Globe2, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import ProfileAvatar from '../features/profiles/components/ProfileAvatar';
import '../styles/navbar.css';

export default function Navbar() {
  const { isAuthenticated, profile, user, signOut } = useAuth();
  const navigate = useNavigate();

  const displayName = profile?.fullName ?? user?.email ?? 'Member';

  async function handleSignOut() {
    await signOut();
    navigate('/login', { replace: true });
  }

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand" aria-label="Diaspora KE home">
          <span className="brand-mark" aria-hidden="true">
            <Globe2 size={19} strokeWidth={2.2} />
          </span>
          Diaspora KE
        </Link>

        <nav aria-label="Main navigation">
          <ul className="nav-links">
            <li>
              <NavLink to="/">Home</NavLink>
            </li>
            <li>
              <Link to="/#how-it-works">How it works</Link>
            </li>
            <li>
              <Link to="/#trust-and-safety">Trust and safety</Link>
            </li>
          </ul>
        </nav>

        <div className="nav-actions">
          {isAuthenticated ? (
            <>
              <Link to="/dashboard" className="nav-user" aria-label="Go to your dashboard">
                <ProfileAvatar url={profile?.avatarUrl ?? null} name={displayName} size="sm" />
                <span className="nav-user-name">{displayName}</span>
              </Link>
              <button type="button" className="btn btn-secondary" onClick={handleSignOut}>
                <LogOut size={16} aria-hidden="true" />
                Log out
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-secondary">
                Log in
              </Link>
              <Link to="/register" className="btn btn-primary">
                Join Diaspora KE
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
