import { Navigate, Route, Routes } from 'react-router-dom';
import SiteLayout from '../layouts/SiteLayout';
import DashboardLayout from '../layouts/DashboardLayout';
import ProtectedRoute from './ProtectedRoute';
import PublicRoute from './PublicRoute';
import Home from '../pages/Home';
import Dashboard from '../pages/Dashboard';
import ComingSoon from '../pages/ComingSoon';
import Terms from '../pages/Terms';
import Privacy from '../pages/Privacy';
import Login from '../features/auth/pages/Login';
import Register from '../features/auth/pages/Register';
import VerifyEmail from '../features/auth/pages/VerifyEmail';
import ForgotPassword from '../features/auth/pages/ForgotPassword';
import ResetPassword from '../features/auth/pages/ResetPassword';
import AuthCallback from '../features/auth/pages/AuthCallback';
import MyProfile from '../features/profiles/pages/MyProfile';
import EditProfile from '../features/profiles/pages/EditProfile';
import Settings from '../features/profiles/pages/Settings';
import DiscoverPeople from '../features/discovery/pages/DiscoverPeople';
import PublicProfile from '../features/discovery/pages/PublicProfile';
import DiscoverCommunities from '../features/communities/pages/DiscoverCommunities';
import CommunityDetails from '../features/communities/pages/CommunityDetails';
import CreateCommunity from '../features/communities/pages/CreateCommunity';
import EditCommunity from '../features/communities/pages/EditCommunity';
import ManageCommunity from '../features/communities/pages/ManageCommunity';
import MyCommunities from '../features/communities/pages/MyCommunities';

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public pages */}
      <Route element={<SiteLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="*" element={<ComingSoon title="Page not found" />} />
      </Route>

      {/* Signed-out only */}
      <Route
        path="/login"
        element={
          <PublicRoute>
            <Login />
          </PublicRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicRoute>
            <Register />
          </PublicRoute>
        }
      />
      <Route path="/signup" element={<Navigate to="/register" replace />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/auth/callback" element={<AuthCallback />} />

      {/* Signed-in pages */}
      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/profile" element={<MyProfile />} />

          {/* Phase 4: people discovery and communities */}
          <Route path="/discover" element={<DiscoverPeople />} />
          <Route path="/people/:id" element={<PublicProfile />} />
          <Route path="/communities" element={<DiscoverCommunities />} />
          <Route path="/communities/me" element={<MyCommunities />} />
          <Route path="/communities/:id" element={<CommunityDetails />} />

          <Route element={<ProtectedRoute requireVerified />}>
            <Route path="/profile/edit" element={<EditProfile />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/communities/new" element={<CreateCommunity />} />
            <Route path="/communities/:id/edit" element={<EditCommunity />} />
            <Route path="/communities/:id/manage" element={<ManageCommunity />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
