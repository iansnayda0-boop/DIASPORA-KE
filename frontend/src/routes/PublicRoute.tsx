import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LoadingScreen from '../components/feedback/LoadingScreen';

interface Props {
  children: ReactNode;
  /** Where to send an already signed-in member. */
  redirectTo?: string;
}

/** Login and registration pages: signed-in members do not need them. */
export default function PublicRoute({ children, redirectTo = '/dashboard' }: Props) {
  const { initialising, isAuthenticated } = useAuth();

  if (initialising) {
    return <LoadingScreen message="Checking your session…" />;
  }

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  return <>{children}</>;
}
