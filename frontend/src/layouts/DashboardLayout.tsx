import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Globe2, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import ProfileAvatar from '../features/profiles/components/ProfileAvatar';
import '../styles/dashboard.css';

/** Shell for signed-in pages. */
export default function DashboardLayout() {
  const { me, profile, user, signOut } = useAuth();
  const navigate = useNavigate();

  const displayName = profile?.fullName ?? me?.profile.fullName ?? user?.email ?? 'Member';
  const avatarUrl = profile?.avatarUrl ?? null;

  async function handleSignOut() {
    await signOut();
    navigate('/login', { replace: true });
  }

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <header className="dashboard-header">
        <div className="container dashboard-header-inner">
          <Link to="/dashboard" className="brand" aria-label="Diaspora KE dashboard">
            <span className="brand-mark" aria-hidden="true">
              <Globe2 size={19} strokeWidth={2.2} />
            </span>
            Diaspora KE
          </Link>

          <nav aria-label="Account navigation">
            <ul className="dashboard-nav">
              <li>
                <NavLink to="/dashboard" end>
                  Dashboard
                </NavLink>
              </li>
              <li>
                <NavLink to="/discover">Discover people</NavLink>
              </li>
              <li>
                <NavLink to="/communities" end>
                  Communities
                </NavLink>
              </li>
              <li>
                <NavLink to="/communities/me">My communities</NavLink>
              </li>
              <li>
                <NavLink to="/profile" end>
                  My profile
                </NavLink>
              </li>
              <li>
                <NavLink to="/settings">Privacy</NavLink>
              </li>
            </ul>
          </nav>

          <div className="dashboard-user">
            <ProfileAvatar url={avatarUrl} name={displayName} size="sm" />
            <span className="dashboard-user-name">{displayName}</span>
            <button type="button" className="btn btn-secondary" onClick={handleSignOut}>
              <LogOut size={16} aria-hidden="true" />
              Log out
            </button>
          </div>
        </div>
      </header>

      <main id="main" className="dashboard-main">
        <div className="container">
          <Outlet />
        </div>
      </main>
    </>
  );
}
