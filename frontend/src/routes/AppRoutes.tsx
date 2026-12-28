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
import AdminOverview from '../features/admin/pages/AdminOverview';
import UserRoleManagement from '../features/admin/pages/UserRoleManagement';
import RoleManagement from '../features/admin/pages/RoleManagement';
import PermissionManagement from '../features/admin/pages/PermissionManagement';
import VerificationManagement from '../features/admin/pages/VerificationManagement';
import AccountRestrictions from '../features/admin/pages/AccountRestrictions';
import AuditLog from '../features/admin/pages/AuditLog';
import RestrictedAccount from '../features/admin/pages/RestrictedAccount';
import Inbox from '../features/messaging/pages/Inbox';
import ConversationPage from '../features/messaging/pages/ConversationPage';
import BlockedUsers from '../features/safety/pages/BlockedUsers';
import MyReports from '../features/safety/pages/MyReports';
import ModerationDashboard from '../features/moderation/pages/ModerationDashboard';
import ReportsQueue from '../features/moderation/pages/ReportsQueue';
import ReportReview from '../features/moderation/pages/ReportReview';
import ModerationHistoryPage from '../features/moderation/pages/ModerationHistoryPage';
import NotificationsPage from '../features/notifications/pages/NotificationsPage';
import NotificationSettingsPage from '../features/notifications/pages/NotificationSettingsPage';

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
          <Route path="/account/restricted" element={<RestrictedAccount />} />
          <Route path="/profile" element={<MyProfile />} />

          {/* Phase 4: people discovery and communities */}
          <Route path="/discover" element={<DiscoverPeople />} />
          <Route path="/people/:id" element={<PublicProfile />} />
          <Route path="/communities" element={<DiscoverCommunities />} />
          <Route path="/communities/me" element={<MyCommunities />} />
          <Route path="/communities/:id" element={<CommunityDetails />} />

          {/* Phase 6: messaging and safety */}
          <Route path="/messages" element={<Inbox />} />
          <Route path="/messages/:id" element={<ConversationPage />} />
          <Route path="/blocked" element={<BlockedUsers />} />
          <Route path="/reports" element={<MyReports />} />

          {/* Phase 7: notifications */}
          <Route path="/notifications" element={<NotificationsPage />} />

          {/* Phase 6: moderation */}
          <Route element={<ProtectedRoute requirePermission="reports.view" />}>
            <Route path="/moderation" element={<ModerationDashboard />} />
            <Route path="/moderation/reports" element={<ReportsQueue />} />
            <Route path="/moderation/reports/:id" element={<ReportReview />} />
            <Route path="/moderation/history" element={<ModerationHistoryPage />} />
          </Route>

          {/* RBAC: administration */}
          <Route element={<ProtectedRoute requirePermission="users.view" />}>
            <Route path="/admin" element={<AdminOverview />} />
            <Route path="/admin/users" element={<UserRoleManagement />} />
            <Route path="/admin/verifications" element={<VerificationManagement />} />
          </Route>
          <Route element={<ProtectedRoute requirePermission="roles.view" />}>
            <Route path="/admin/roles" element={<RoleManagement />} />
            <Route path="/admin/permissions" element={<PermissionManagement />} />
          </Route>
          <Route element={<ProtectedRoute requirePermission="users.suspend" />}>
            <Route path="/admin/restrictions" element={<AccountRestrictions />} />
          </Route>
          <Route element={<ProtectedRoute requirePermission="audit.view" />}>
            <Route path="/admin/audit" element={<AuditLog />} />
          </Route>

          <Route element={<ProtectedRoute requireVerified />}>
            <Route path="/profile/edit" element={<EditProfile />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/settings/notifications" element={<NotificationSettingsPage />} />
            <Route path="/communities/new" element={<CreateCommunity />} />
            <Route path="/communities/:id/edit" element={<EditCommunity />} />
            <Route path="/communities/:id/manage" element={<ManageCommunity />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
