# Diaspora KE — Advanced Community Connectivity System

Date: 2026-12-29

This report covers the three connected modules added to the existing Diaspora KE application:

- Module A: Smart Member Discovery and Networking
- Module B: Real-Time Notifications Centre
- Module C: International Events and Gatherings

The work reuses the existing React/Vite frontend, Express/TypeScript backend, Supabase Auth, PostgreSQL schema, Row Level Security (RLS), RBAC permissions, storage buckets, moderation system and Phase 7 `/notifications` service. No existing table, identity system or messaging flow was replaced.

## 1. Features implemented

### Module A — Discovery and networking

- `Discover People` page with debounced search, server-side filtering and pagination.
- Search fields: name, username, country, city, profession, skills, bio and interests through the existing profile search and the new `discovery_profile_ids` database function.
- Filters: country, city, profession, interests (any/all), languages, verification status, community membership and optional `Kenyans Near Me`.
- Discovery sections: suggested members with reasons, similar interests, shared communities, verified members, professional networking suggestions, recently active, recently joined and near-me members.
- Profile cards show only permitted fields: photo, name, username, country/city, profession, interests, languages, bio, verification badge, connection state and allowed actions.
- Connection lifecycle: send, accept, decline, cancel outgoing request and remove connection. States are exposed as `NOT_CONNECTED`, `REQUEST_SENT`, `REQUEST_RECEIVED`, `CONNECTED`, `BLOCKED`.
- New `Connections` page with incoming, outgoing, established and suggested tabs.
- `Kenyans Near Me` uses only shared country/city data when a member opts in. No device location or precise address is collected.
- Privacy controls: visibility, discoverable flag, show country/city/interests/professional info/activity, allow connection requests, allow direct messages and location discovery.
- Blocking and reporting reuse the existing safety dialogs, `/blocks` rules, `hidden_pair()` checks and moderation workflow.

### Module B — Notifications centre

- Existing `/notifications` service, table and preferences reused.
- Added mark as unread and clear all notifications actions and endpoints.
- Added Supabase Realtime subscription for the signed-in user's own `notifications` rows, filtered by `user_id`, with one shared channel per user, subscription cleanup, reconnect refresh and polling fallback.
- Unread badge refreshes from Realtime and notification actions.
- New event notification triggers: pending registration, waitlist registration, approved/rejected registration, waitlist promotion, event reminders, event announcements and event updated/cancelled links to event detail pages.
- Notification preference page states clearly that in-app and email channels are available and browser push is not available yet.

### Module C — Events

- Event discovery page with search, category, format, country, city, date range, availability filter and sorts: upcoming, recently added, most registered and featured.
- Event creation/editing form with physical, online and hybrid formats, IANA time zones, UTC storage conversion, capacity, registration deadline, approval requirement and waitlist setting.
- Time-zone helper converts wall-clock form values to UTC and back, including daylight-saving offsets.
- Event detail page with poster/cover, full details, local and event time zone display, venue map link (OpenStreetMap), online joining details for allowed users, announcements, save/unsave, share, report and contact organiser.
- Real registration workflow with statuses `PENDING`, `CONFIRMED`, `WAITLISTED`, `CANCELLED`, `REJECTED`.
- Atomic registration and cancellation functions enforce capacity, deadline, duplicate prevention, approval and waitlist promotion.
- Organiser dashboard shows registration counts, attendee list by status, approve/reject actions, announcements and event cancellation.
- Event calendar page with monthly grid and list of events in the selected month.
- Saved events are persisted in `event_saved_items`.
- Event announcements are persisted in `event_announcements` and notify confirmed attendees.
- Event reports reuse the existing report dialog; moderators can hide and restore events from report review.
- Admin event category management page and API for listing, creating and activating/deactivating categories.
- Featured event control is limited to administrators through an RBAC-protected RPC.

## 2. Existing architecture reused

- React 18 + Vite + TypeScript frontend and Express + TypeScript backend.
- Supabase Auth and `AuthenticatedUser` identity from the existing token verification.
- Existing `profiles`, `user_interests`, `interests`, `connection_requests`, `connection_requests` lifecycle RPCs, `blocks`, `reports`, `moderation_actions`, `audit_events`, `communities`, `community_memberships`, `notifications`, `notification_preferences`, `notification_email_outbox`, `events`, `event_categories`, `event_attendees`.
- Existing RLS patterns, `hidden_pair()`, `blocked_user_ids()`, `can_manage_event()`, `can_manage_community()`, `rbac_has_permission()`, `write_audit_event()`.
- Existing storage buckets `profile-avatars`, `event-posters`, `event-covers` and their upload flows.
- Existing notification service-role writer and dedupe key mechanism.
- Existing `ReportDialog`, `BlockUserDialog`, `ProfileAvatar`, `Alert`, `LoadingScreen`, CSS tokens and responsive breakpoints.

## 3. Files created

### Database

- `database/migrations/0038_advanced_community_connectivity.sql`

### Backend

- `backend/src/modules/events/eventReminder.service.ts`
- `backend/src/scripts/dispatchEventReminders.ts`
- `backend/tests/phase8AdvancedConnectivity.test.ts`

### Frontend

- `frontend/src/features/discovery/components/ConnectionButton.tsx`
- `frontend/src/features/discovery/components/SuggestedMembers.tsx`
- `frontend/src/features/connections/pages/ConnectionsPage.tsx`
- `frontend/src/features/events/components/EventCard.tsx`
- `frontend/src/features/events/components/EventRegistrationButton.tsx`
- `frontend/src/features/events/components/EventForm.tsx`
- `frontend/src/features/events/components/EventOrganizerDashboard.tsx`
- `frontend/src/features/events/components/EventCalendar.tsx`
- `frontend/src/features/events/pages/EventsDiscovery.tsx`
- `frontend/src/features/events/pages/EventDetail.tsx`
- `frontend/src/features/events/pages/EventFormPage.tsx`
- `frontend/src/features/events/pages/EventManagePage.tsx`
- `frontend/src/features/events/pages/MyEventsPage.tsx`
- `frontend/src/features/events/pages/EventCalendarPage.tsx`
- `frontend/src/features/events/eventUtils.ts`
- `frontend/src/features/events/events.css`
- `frontend/src/features/events/events.test.ts`
- `frontend/src/features/admin/pages/AdminEventCategories.tsx`

### Documentation

- `docs/reports/ADVANCED_COMMUNITY_CONNECTIVITY_REPORT.md`

## 4. Files modified

### Backend

- `backend/package.json` — added `events:reminders` script.
- `backend/src/server.ts` — starts and stops the event reminder worker.
- `backend/src/utils/supabaseErrors.ts` — new RPC error mappings.
- Discovery: `backend/src/modules/discovery/discovery.{types,validation,repository,service,controller,routes}.ts`.
- Connections: `backend/src/modules/connections/connection.{types,service}.ts`.
- Events: `backend/src/modules/events/event.{types,validation,repository,service,controller,routes}.ts`.
- Profiles: `backend/src/modules/profiles/profile.{types,validation,service}.ts`.
- Notifications: `notification.{types,repository,routes}.ts`, `controllers/notification.controller.ts`, `services/notification.service.ts`, `services/notificationTemplate.service.ts`, `services/notificationTriggers.service.ts`.
- Admin: `backend/src/modules/admin/admin.{controller,routes,service,validation}.ts`.
- Moderation: `backend/src/modules/moderation/moderation.{controller,routes,service,repository,validation}.ts`.
- Tests: `backend/tests/phase7Notifications.test.ts` updated for the new `/events` link.

### Frontend

- `frontend/src/types/index.ts` — extended own/visible profile and privacy input types.
- `frontend/src/routes/AppRoutes.tsx` — new events, connections and admin event category routes.
- `frontend/src/routes/NavigationMenu.tsx` — `Discover People`, `My connections`, `Events`, `My events`, `Event calendar`, `Create event` and admin `Event categories` links.
- Discovery: `frontend/src/features/discovery/types.ts`, `services/discoveryService.ts`, `pages/DiscoverPeople.tsx`, `pages/PublicProfile.tsx`, `components/PeopleCard.tsx`, `components/PeopleFilters.tsx`, `components/PeopleSearch.tsx`.
- Profiles: `frontend/src/features/profiles/components/ProfileForm.tsx`, `components/PrivacySettings.tsx`, `validation/profileSchemas.ts`, `validation/profileSchemas.test.ts`.
- Notifications: `frontend/src/features/notifications/services/notificationService.ts`, `hooks/useUnreadNotifications.ts`, `hooks/useNotifications.ts`, `components/NotificationCard.tsx`, `components/NotificationList.tsx`, `pages/NotificationsPage.tsx`, `pages/NotificationSettingsPage.tsx`.
- Events: `frontend/src/features/events/types.ts`, `services/eventService.ts`.
- Admin: `frontend/src/features/admin/services/adminService.ts`.
- Moderation: `frontend/src/features/moderation/services/moderationService.ts`, `pages/ReportReview.tsx`.
- Styles: `frontend/src/styles/discovery.css`; new `frontend/src/features/events/events.css`.

## 5. Database migration

Migration: `database/migrations/0038_advanced_community_connectivity.sql`.

It is additive and wrapped in a transaction. It does not drop or reset application data. It drops only the old `create_event` overload so the new approval/waitlist parameters have one RPC target, redefines existing event RPCs, and drops/re-adds the old attendee shape constraint to allow registration statuses.

Apply pending migrations in order. Earlier migrations `0036_interests_catalogue_and_custom.sql` and `0037_admin_user_management.sql` were also created before this task and may still be unapplied on the hosted project. Confirm which migrations are already applied before running anything.

## 6. Tables created or modified

### Created

- `public.event_saved_items` — one row per saved event per member, primary key `(user_id, event_id)`.
- `public.event_announcements` — organiser announcements per event with title/body length checks.

### Modified

- `public.profiles` — added `languages`, `skills`, privacy/discovery flags, `allow_connection_requests`, `allow_direct_messages`, `location_discovery`, `last_active_at`; added length constraints and discovery indexes.
- `public.notifications` — added `notifications_user_type_idx`; added table to `supabase_realtime` publication when it exists.
- `public.events` — added `registration_requires_approval`, `waitlist_enabled`, `is_featured`, `hidden_by_moderation`, `hidden_at`, `hidden_by`, `hidden_reason`; added hidden-shape and reason-length constraints; granted select/update on new columns.
- `public.event_categories` — added `is_active`, `updated_at`; seeded 11 categories.
- `public.event_attendees` — added `registration_status event_registration_status` with shape constraint and index; legacy `status` stays synced (`GOING` only for `CONFIRMED`).
- `public.permissions` / `public.role_permissions` — added `events.manage` and granted it to `admin`; `super_admin` keeps its existing bypass.

### New enum

- `public.event_registration_status` = `PENDING`, `CONFIRMED`, `WAITLISTED`, `CANCELLED`, `REJECTED`.

## 7. RLS policies created or updated

- `event_saved_items`: own select, own insert only when `event_can_view(event_id)`, own delete.
- `event_announcements`: select only for event managers or confirmed attendees.
- `notifications`: existing RLS policies reused; Realtime publication added. No new notification table or competing notification system was created.
- `profiles`, `events`, `event_attendees`, `connection_requests`, `blocks`, `reports`: existing RLS policies reused. New RPCs are `SECURITY DEFINER` and read `auth.uid()`.
- `event_can_view` updated to hide moderated events, respect community membership and allow active registrations (`CONFIRMED`, `PENDING`, `WAITLISTED`) for community events.
- `send_connection_request`, `conversation_can_send` and `start_conversation` updated to honour the new profile preferences.

## 8. API endpoints created or updated

### Discovery

- `GET /api/discovery/people` — new filters: `q`, `country`, `city`, `profession`, `interests`, `match`, `languages`, `verified`, `community`, `nearMe`, `sort=active`.
- `GET /api/discovery/sections`
- `GET /api/discovery/languages`
- Existing `GET /api/discovery/people/:id`, `/countries`, `/cities`, `/interests` updated for the new data model.
- `GET /api/connections/suggestions` — now returns explainable `reasons`.

### Notifications

- `DELETE /api/notifications/clear`
- `PATCH /api/notifications/:id/unread`
- Existing list, unread-count, read, read-all, delete and preference endpoints reused.

### Events

- `GET /api/events` — new sorts `popular`, `featured`; default visibility now includes public, visible community and own events.
- `POST /api/events` — accepts approval and waitlist settings.
- `PATCH /api/events/:id` — accepts approval and waitlist settings.
- `POST /api/events/:id/save`
- `DELETE /api/events/:id/save`
- `GET /api/events/:id/announcements`
- `POST /api/events/:id/announcements`
- `POST /api/events/:id/registrations/:userId/review`
- Existing `GET /api/events/:id`, `/me`, `/categories`, `/countries`, `/cities`, `/rsvp`, `/cancel`, `/attendees`, image endpoints updated.

### Admin

- `GET /api/admin/event-categories`
- `POST /api/admin/event-categories`
- `PATCH /api/admin/event-categories/:slug`
- `PATCH /api/admin/events/:id/featured`
- New permission: `events.manage`.

### Moderation

- `POST /api/moderation/events/:id/hide`
- `POST /api/moderation/events/:id/restore`

## 9. Real-time subscriptions

- `NotificationBell` and notification pages subscribe with Supabase Realtime to `postgres_changes` on `public.notifications`, filtered by `user_id=eq.<signed-in-user>`.
- One shared channel per user avoids duplicate subscriptions; channels are removed when the last listener unmounts.
- On `SUBSCRIBED` (including reconnect) and on every change, the unread count reloads.
- Polling every 60 seconds remains as a fallback.
- RLS on `notifications` remains the access control; the client filter is not trusted for authorization.

## 10. Background jobs and scheduling

- `backend/src/modules/events/eventReminder.service.ts` sends 24-hour and 1-hour reminders for published, non-hidden events and confirmed registrations.
- Reminder pass interval: 5 minutes by default (`EVENT_REMINDER_INTERVAL_MS`, minimum 60 seconds).
- The API server starts the worker on boot and stops it on shutdown.
- `npm run events:reminders -w backend` runs one pass; add `-- --loop` to run continuously.
- Set `EVENT_REMINDERS_DISABLED=true` to disable the in-process worker.
- Reminder notifications use existing `notify()` dedupe keys, so repeated passes do not duplicate notifications.
- Existing `npm run emails:dispatch -w backend -- --loop` remains the email outbox worker for email delivery where Resend is configured.

## 11. Security controls

- All new routes require authentication; sensitive writes also require a verified email and active account where applicable.
- Ownership and role checks are server-side: event managers, community managers, report moderators and admins are checked from the database identity and RBAC permissions, never from client-supplied role fields.
- Discovery queries always filter `discoverable = true`, non-private profiles, blocked pairs, and mask fields according to member privacy flags.
- Private profiles are not returned by discovery search or direct discovery profile lookup through RLS and the backend checks.
- Location discovery is opt-in, city/country level only, and is forced off for private or non-discoverable profiles.
- Connection operations remain server-side and idempotent; duplicate, self and blocked requests are rejected in SQL.
- Notifications can be read/updated only by the recipient under existing RLS; new event notification generation runs server-side with service role and dedupe keys.
- Event registration statuses and capacity are enforced in a row-locked SQL function to prevent overbooking under concurrent requests.
- Event saved items and announcements are protected by RLS.
- Moderation hide/restore and featured event changes write audit events and require existing RBAC permissions.
- No service-role key or email secret is exposed to frontend code.

## 12. Tests executed and results

Commands run after the final changes:

- `cd backend && npm test` → **17 test files passed, 243 tests passed**.
- `cd frontend && npm test` → **8 test files passed, 50 tests passed**.
- `cd backend && npm run build` → passed.
- `cd frontend && npm run build` → passed (Vite production build).

New tests added:

- `backend/tests/phase8AdvancedConnectivity.test.ts` — discovery query parsing and limits, event validation rules, event notification templates, reminder worker no-config guard, and route authentication checks.
- `frontend/src/features/events/events.test.ts` — event query serialization, time-zone conversion (including DST), registration labels and new discovery filters.

Existing tests were kept green. One existing notification template assertion was updated from `/dashboard` to `/events` because event detail links now exist.

## 13. Build results

- Backend TypeScript build: passed.
- Frontend TypeScript check and Vite production build: passed.
- Bundle warning: the main JS chunk is about 927 kB minified (248 kB gzip). This warning existed as a scalability note; route-level code splitting can be added later.

## 14. Outstanding issues and untested items

- **Migration `0038` has not been applied to a live Supabase project in this environment.** There is no local Supabase CLI, `psql`, database password or browser here. SQL syntax, RLS behaviour, Realtime delivery, waitlist concurrency, storage policies and end-to-end UI flows could not be verified live.
- Earlier migrations `0036` and `0037` also need to be confirmed as applied before or with `0038`.
- **Browser push notifications are not implemented.** The preference page says so. Email delivery uses the existing outbox/Resend worker; reminders themselves insert in-app notifications and queue email through the existing notification preferences/outbox path where configured.
- **Social post/comment notifications are not implemented** because the existing application has no posts, comments or likes feature. No fake category or endpoint was added.
- Event images are uploaded after the event exists: create the event first, then add poster/cover on the edit page.
- The calendar loads up to 10 pages of 24 events for a selected month; a month with more than 240 events would need a dedicated calendar API or cursor.
- The reminder worker runs inside the API process. For multi-instance deployments, either leave it enabled (dedupe keys prevent duplicates) or disable it and run one `--loop` process/cron job.
- UI was not viewed in a browser. Type checks and the production build pass, but visual layout and responsive behaviour still need a browser review after migrations and environment setup.

## 15. Required environment variables

### Backend (`backend/.env`)

Existing values are required;

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (notifications, reminders, admin/storage operations)
- `PORT` (optional, existing default)
- Existing email variables if email notifications are enabled: `RESEND_API_KEY`, `EMAIL_FROM`
- New optional reminder controls:
  - `EVENT_REMINDER_INTERVAL_MS` (default `300000`, minimum `60000`)
  - `EVENT_REMINDERS_DISABLED=true` to disable in-process reminders

### Frontend (`frontend/.env`)

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_API_URL` (defaults to `http://localhost:5000/api`)

Never put `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY` or `EMAIL_FROM` in frontend variables.

## 16. Commands to run the application

From the project root:

```bash
npm install
npm run dev
```

Workspace-specific checks:

```bash
npm run typecheck
npm run test
npm run build
```

Backend and frontend can also be run separately:

```bash
npm run dev -w backend
npm run dev -w frontend
```

Reminder worker commands:

```bash
npm run events:reminders -w backend
npm run events:reminders -w backend -- --loop
```

Email outbox worker (if email delivery is configured):

```bash
npm run emails:dispatch -w backend -- --loop
```

## 17. Safe migration instructions

1. Take a backup/snapshot of the Supabase project before applying migrations.
2. In the Supabase Dashboard SQL Editor, check which migrations are already applied (for example look for objects from `0033`–`0037` or track them in your migration log).
3. Apply any pending earlier migrations first, in numeric order: `0033` (if missing), `0034`, `0035`, `0036`, `0037`.
4. Apply `database/migrations/0038_advanced_community_connectivity.sql` as one SQL script in the SQL Editor. It runs inside `begin; ... commit;` and is guarded with `if not exists` / `or replace` where possible.
5. Confirm no errors. Then verify quickly in SQL Editor:

```sql
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
  and column_name in ('languages','skills','location_discovery','allow_connection_requests');

select enumlabel from pg_enum e
join pg_type t on t.oid = e.enumtypid
where t.typname = 'event_registration_status';

select slug, is_active from public.event_categories order by sort_order;

select tablename from pg_publication_tables
where pubname = 'supabase_realtime' and tablename = 'notifications';
```

6. Reload the PostgREST schema cache if Supabase asks, or wait briefly. Rebuild/restart the backend so the reminder worker starts with the new schema.
7. Test with a non-admin member and an admin account: discovery search, connection request, notification bell realtime update, event creation, registration, waitlist/approval, organiser dashboard, announcements, report/hide/restore and saved event. Use a browser and the Supabase Realtime inspector to verify delivery.
