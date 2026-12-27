import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LoadingScreen from '../components/feedback/LoadingScreen';

interface Props {
  /** Send members with an unconfirmed email to the verification page. */
  requireVerified?: boolean;
}

/**
 * Frontend route guard. It improves the experience; it is not the security
 * boundary. Every protected API endpoint checks the token again on the server.
 */
export default function ProtectedRoute({ requireVerified = false }: Props) {
  const { initialising, isAuthenticated, emailVerified, user } = useAuth();
  const location = useLocation();

  if (initialising) {
    return <LoadingScreen message="Checking your session…" />;
  }

  if (!isAuthenticated) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" state={{ from }} replace />;
  }

  if (requireVerified && !emailVerified) {
    const email = user?.email ?? '';
    return <Navigate to={`/verify-email?email=${encodeURIComponent(email)}`} replace />;
  }

  return <Outlet />;
}
