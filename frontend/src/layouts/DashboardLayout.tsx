import { Link, NavLink, Outlet } from 'react-router-dom';
import { Globe2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import ProfileAvatar from '../features/profiles/components/ProfileAvatar';
import NotificationBell from '../features/notifications/components/NotificationBell';
import '../styles/dashboard.css';

/** Shell for signed-in pages. */
export default function DashboardLayout() {
  const { me, profile, user } = useAuth();

  const displayName = profile?.fullName ?? me?.profile.fullName ?? user?.email ?? 'Member';
  const avatarUrl = profile?.avatarUrl ?? null;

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
                <NavLink to="/messages">Messages</NavLink>
              </li>
              <li>
                <NavLink to="/profile" end>
                  My profile
                </NavLink>
              </li>
              <li>
                <NavLink to="/settings">Privacy</NavLink>
              </li>
              <li>
                <NavLink to="/blocked">Blocked members</NavLink>
              </li>
              <li>
                <NavLink to="/reports">My reports</NavLink>
              </li>
              <li>
                <NavLink to="/notifications">Notifications</NavLink>
              </li>
              {me?.user.permissions.includes('reports.view') ? (
                <li>
                  <NavLink to="/moderation" end>
                    Moderation
                  </NavLink>
                </li>
              ) : null}
              {me?.user.permissions.includes('users.view') ? (
                <li>
                  <NavLink to="/admin" end>
                    Administration
                  </NavLink>
                </li>
              ) : null}
              {me?.user.permissions.includes('users.view') ? (
                <li>
                  <NavLink to="/admin/users">Users</NavLink>
                </li>
              ) : null}
              {me?.user.permissions.includes('users.verify') ? (
                <li>
                  <NavLink to="/admin/verifications">Verification</NavLink>
                </li>
              ) : null}
              {me?.user.permissions.includes('roles.view') ? (
                <li>
                  <NavLink to="/admin/roles">Roles</NavLink>
                </li>
              ) : null}
              {me?.user.permissions.includes('roles.view') ? (
                <li>
                  <NavLink to="/admin/permissions">Permissions</NavLink>
                </li>
              ) : null}
              {me?.user.permissions.includes('users.suspend') ? (
                <li>
                  <NavLink to="/admin/restrictions">Restrictions</NavLink>
                </li>
              ) : null}
              {me?.user.permissions.includes('audit.view') ? (
                <li>
                  <NavLink to="/admin/audit">Audit log</NavLink>
                </li>
              ) : null}
            </ul>
          </nav>

          <div className="dashboard-user">
            <NotificationBell />
            <ProfileAvatar url={avatarUrl} name={displayName} size="sm" />
            <span className="dashboard-user-name">{displayName}</span>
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
