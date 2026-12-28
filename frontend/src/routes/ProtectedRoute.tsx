import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LoadingScreen from '../components/feedback/LoadingScreen';

interface Props {
  /** Send members with an unconfirmed email to the verification page. */
  requireVerified?: boolean;
  /** Require a server-resolved permission in addition to authentication. */
  requirePermission?: string;
}

/**
 * Frontend route guard. It improves the experience; it is not the security
 * boundary. Every protected API endpoint checks the token again on the server.
 */
export default function ProtectedRoute({ requireVerified = false, requirePermission }: Props) {
  const { initialising, isAuthenticated, emailVerified, user, me, profileLoading } = useAuth();
  const location = useLocation();

  if (initialising) {
    return <LoadingScreen message="Checking your session…" />;
  }

  if (!isAuthenticated) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" state={{ from }} replace />;
  }

  if (
    me?.user.accountStatus === 'SUSPENDED' &&
    location.pathname !== '/account/restricted'
  ) {
    return <Navigate to="/account/restricted" replace />;
  }

  if (requirePermission) {
    if (profileLoading) {
      return <LoadingScreen message="Checking your permissions…" />;
    }
    if (!me) return <Navigate to="/dashboard" replace />;
    if (!me.user.permissions.includes(requirePermission)) {
      return <Navigate to="/dashboard" replace />;
    }
  }

  if (requireVerified && !emailVerified) {
    const email = user?.email ?? '';
    return <Navigate to={`/verify-email?email=${encodeURIComponent(email)}`} replace />;
  }

  return <Outlet />;
}
