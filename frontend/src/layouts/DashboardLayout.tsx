import { useEffect } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Globe2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import ProfileAvatar from '../features/profiles/components/ProfileAvatar';
import NotificationBell from '../features/notifications/components/NotificationBell';
import * as messagingService from '../features/messaging/services/messagingService';
import NavigationMenu from '../components/NavigationMenu';
import '../styles/dashboard.css';

/** Shell for signed-in pages. */
export default function DashboardLayout() {
  const { me, profile, user, emailVerified } = useAuth();

  const displayName = profile?.fullName ?? me?.profile.fullName ?? 'Member';
  const avatarUrl = profile?.avatarUrl ?? null;

  useEffect(() => {
    if (!user?.id || !emailVerified) return;
    const heartbeat = () => {
      messagingService.updatePresence().catch((caught: unknown) => {
        console.error('[messaging] presence could not be updated', caught);
      });
    };
    heartbeat();
    const interval = window.setInterval(heartbeat, 60_000);
    return () => window.clearInterval(interval);
  }, [emailVerified, user?.id]);

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <header className="dashboard-header">
        <div className="container dashboard-header-inner">
          <div className="dashboard-header-leading">
            <NavigationMenu />
            <Link to="/dashboard" className="brand" aria-label="Diaspora KE dashboard">
              <span className="brand-mark" aria-hidden="true">
                <Globe2 size={19} strokeWidth={2.2} />
              </span>
              Diaspora KE
            </Link>
          </div>

          <div className="dashboard-user">
            <NotificationBell />
            <Link to="/profile" className="dashboard-user-profile" aria-label={`View profile: ${displayName}`}>
              <ProfileAvatar url={avatarUrl} name={displayName} size="sm" />
              <span className="dashboard-user-name">{displayName}</span>
            </Link>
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
