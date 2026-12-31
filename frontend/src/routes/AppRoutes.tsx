import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import SiteLayout from '../layouts/SiteLayout';
import DashboardLayout from '../layouts/DashboardLayout';
import ProtectedRoute from './ProtectedRoute';
import PublicRoute from './PublicRoute';

const Home = lazy(() => import('../pages/Home'));
const Dashboard = lazy(() => import('../pages/Dashboard'));
const ComingSoon = lazy(() => import('../pages/ComingSoon'));
const Terms = lazy(() => import('../pages/Terms'));
const Privacy = lazy(() => import('../pages/Privacy'));
const Login = lazy(() => import('../features/auth/pages/Login'));
const Register = lazy(() => import('../features/auth/pages/Register'));
const VerifyEmail = lazy(() => import('../features/auth/pages/VerifyEmail'));
const ForgotPassword = lazy(() => import('../features/auth/pages/ForgotPassword'));
const ResetPassword = lazy(() => import('../features/auth/pages/ResetPassword'));
const AuthCallback = lazy(() => import('../features/auth/pages/AuthCallback'));
const MyProfile = lazy(() => import('../features/profiles/pages/MyProfile'));
const EditProfile = lazy(() => import('../features/profiles/pages/EditProfile'));
const Settings = lazy(() => import('../features/profiles/pages/Settings'));
const DiscoverPeople = lazy(() => import('../features/discovery/pages/DiscoverPeople'));
const PublicProfile = lazy(() => import('../features/discovery/pages/PublicProfile'));
const ConnectionsPage = lazy(() => import('../features/connections/pages/ConnectionsPage'));
const EventsDiscovery = lazy(() => import('../features/events/pages/EventsDiscovery'));
const EventDetail = lazy(() => import('../features/events/pages/EventDetail'));
const EventFormPage = lazy(() => import('../features/events/pages/EventFormPage'));
const EventManagePage = lazy(() => import('../features/events/pages/EventManagePage'));
const EventCalendarPage = lazy(() => import('../features/events/pages/EventCalendarPage'));
const MyEventsPage = lazy(() => import('../features/events/pages/MyEventsPage'));
const AdminEventCategories = lazy(() => import('../features/admin/pages/AdminEventCategories'));
const DiscoverCommunities = lazy(() => import('../features/communities/pages/DiscoverCommunities'));
const CommunityDetails = lazy(() => import('../features/communities/pages/CommunityDetails'));
const CreateCommunity = lazy(() => import('../features/communities/pages/CreateCommunity'));
const EditCommunity = lazy(() => import('../features/communities/pages/EditCommunity'));
const ManageCommunity = lazy(() => import('../features/communities/pages/ManageCommunity'));
const MyCommunities = lazy(() => import('../features/communities/pages/MyCommunities'));
const AdminOverview = lazy(() => import('../features/admin/pages/AdminOverview'));
const UserRoleManagement = lazy(() => import('../features/admin/pages/UserRoleManagement'));
const RoleManagement = lazy(() => import('../features/admin/pages/RoleManagement'));
const PermissionManagement = lazy(() => import('../features/admin/pages/PermissionManagement'));
const VerificationManagement = lazy(() => import('../features/admin/pages/VerificationManagement'));
const AccountRestrictions = lazy(() => import('../features/admin/pages/AccountRestrictions'));
const AuditLog = lazy(() => import('../features/admin/pages/AuditLog'));
const RestrictedAccount = lazy(() => import('../features/admin/pages/RestrictedAccount'));
const MessagesLayout = lazy(() => import('../features/messaging/pages/MessagesLayout'));
const Inbox = lazy(() => import('../features/messaging/pages/Inbox'));
const ConversationPage = lazy(() => import('../features/messaging/pages/ConversationPage'));
const DiscoverVerifiedMembers = lazy(() => import('../features/messaging/pages/DiscoverVerifiedMembers'));
const MessagingPrivacySettingsPage = lazy(() => import('../features/messaging/pages/MessagingPrivacySettingsPage'));
const StatusPage = lazy(() => import('../features/status/pages/StatusPage'));
const BlockedUsers = lazy(() => import('../features/safety/pages/BlockedUsers'));
const MyReports = lazy(() => import('../features/safety/pages/MyReports'));
const ModerationDashboard = lazy(() => import('../features/moderation/pages/ModerationDashboard'));
const ReportsQueue = lazy(() => import('../features/moderation/pages/ReportsQueue'));
const ReportReview = lazy(() => import('../features/moderation/pages/ReportReview'));
const ModerationHistoryPage = lazy(() => import('../features/moderation/pages/ModerationHistoryPage'));
const NotificationsPage = lazy(() => import('../features/notifications/pages/NotificationsPage'));
const NotificationSettingsPage = lazy(() => import('../features/notifications/pages/NotificationSettingsPage'));

export default function AppRoutes() {
  return (
    <Suspense fallback={<div role="status" className="route-loading">Loading page…</div>}>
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
          <Route path="/connections" element={<ConnectionsPage />} />
          <Route path="/people/:id" element={<PublicProfile />} />

          {/* Advanced connectivity: international events */}
          <Route path="/events" element={<EventsDiscovery />} />
          <Route path="/events/calendar" element={<EventCalendarPage />} />
          <Route path="/events/me" element={<MyEventsPage />} />
          <Route path="/events/new" element={<EventFormPage />} />
          <Route path="/events/:id" element={<EventDetail />} />
          <Route path="/events/:id/edit" element={<EventFormPage />} />
          <Route path="/events/:id/manage" element={<EventManagePage />} />
          <Route path="/communities" element={<DiscoverCommunities />} />
          <Route path="/communities/me" element={<MyCommunities />} />
          <Route path="/communities/:id" element={<CommunityDetails />} />

          {/* Phase 6: messaging and safety */}
          <Route path="/messages/discover" element={<DiscoverVerifiedMembers />} />
          <Route path="/messages" element={<MessagesLayout />}>
            <Route index element={<Inbox />} />
            <Route path=":id" element={<ConversationPage />} />
          </Route>
          {/* Status updates */}
          <Route path="/status" element={<StatusPage />} />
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
          <Route element={<ProtectedRoute requirePermission="events.manage" />}>
            <Route path="/admin/event-categories" element={<AdminEventCategories />} />
          </Route>

          <Route element={<ProtectedRoute requireVerified />}>
            <Route path="/profile/edit" element={<EditProfile />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/settings/notifications" element={<NotificationSettingsPage />} />
            <Route path="/settings/messaging" element={<MessagingPrivacySettingsPage />} />
            <Route path="/communities/new" element={<CreateCommunity />} />
            <Route path="/communities/:id/edit" element={<EditCommunity />} />
            <Route path="/communities/:id/manage" element={<ManageCommunity />} />
          </Route>
        </Route>
      </Route>
    </Routes>
    </Suspense>
  );
}
