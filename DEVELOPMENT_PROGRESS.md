# Development progress

Last update: 28 December 2026

## Current Supabase go-live status

- Applied migrations `0001`–`0029` in order to the `Diaspora KE` project and
  verified all 29 entries in migration history.
- Ran `database/tests/role_based_access_control_test.sql`; it returned the
  required `RBAC database policy tests passed` result.
- Bootstrapped the first Super Admin for a verified account after explicit
  confirmation. A database-backed permission check and the `/admin` overview
  both succeeded.
- Desktop overview was visually checked. Mobile viewport and the remaining
  admin pages are still pending.

## Phases

| Phase | State |
| --- | --- |
| 1 – Foundation | Complete |
| 2 – Database foundation | Never built separately; created piece by piece in Phases 3 and 4 |
| 3 – Authentication and profiles | Code complete and audited; migrations applied, broader live auth/profile verification pending |
| 4 – Discovery and communities | Code complete and checked; migrations applied, RLS journey and browser acceptance checks pending |
| 5 to 8 | In progress; migrations 0001–0029 applied and RBAC database test passed; mobile/admin-page review pending |

## Phase 3 log

### 3.1 Inspection

- Read every existing file in `backend/`, `frontend/` and `docs/`.
- Found a working Phase 1: API with `/api/health`, client, shared response envelope, env templates.
- Found **no** database folder, migrations, RLS policies, Supabase credentials or auth code.
- Found a root `package.json` with npm workspaces, which contradicts AD-01. AD-01 was corrected.

### 3.2 Authentication foundation

- Added `zod` to the backend; `react-hook-form`, `zod`, `@hookform/resolvers` and `vitest` to the
  frontend.
- `backend/src/config/supabase.ts`: public, user-scoped and service-role clients plus config
  guards. `services/supabaseClient.ts` now re-exports it.
- `frontend/src/services/supabase.ts`: browser client, PKCE flow, session persistence.
- `frontend/src/services/api.ts`: optional `auth: true` adds the access token.

### 3.3 Registration, 3.4 Email verification, 3.5 Login and logout

- Pages: `/register`, `/login`, `/verify-email`, `/auth/callback`.
- `authService.ts` wraps Supabase Auth and maps provider errors to plain messages.
- After sign-up the app never claims the email is verified.

### 3.6 Context and route protection

- `context/AuthContext.tsx`: session restore, auth change subscription, one cached load of
  `/auth/me` and `/profiles/me`, logout clears everything.
- `routes/ProtectedRoute.tsx`, `PublicRoute.tsx`, `AppRoutes.tsx`, `SiteLayout`,
  `DashboardLayout`, `AuthLayout`.

### 3.7 Backend authentication

- `middleware/authenticate.ts`: Bearer parsing, `auth.getUser` verification, role lookup,
  `requireVerifiedEmail`.
- `middleware/authorize.ts`: allow-list and minimum-role checks, deny by default.
- `middleware/validateRequest.ts`: Zod body, params and query validation with field errors.
- Modules: `auth` (me, status, resend), `profiles` (me, patch, privacy, avatar, by id, interests).

### 3.8 Password recovery

- `/forgot-password` always shows the same message.
- `/reset-password` validates the recovery session before showing the form, then signs out and
  sends the member to login.

### 3.9 Profiles, 3.10 Pictures, 3.11 Privacy

- Pages: `/profile`, `/profile/edit`, `/settings`.
- Private `profile-avatars` bucket, 5 MB, JPEG/PNG/WebP, owner folder enforced by policy.
- Avatar upload from the browser, path stored by the API, old object removed on replace or delete.
- Signed avatar URLs, one hour.

### 3.12 Tests

- Backend: 39 tests pass. Frontend: 19 tests pass.
- Live Supabase tests cannot run yet: migrations not applied. See `docs/testing/PHASE_3_TEST_REPORT.md`.

### 3.14 Audit before Phase 4

- Read every Phase 3 file again and listed the defects. Details and fixes are in
  `docs/testing/PHASE_3_TEST_REPORT.md` (section "Code audit before Phase 4") and in AD-14 to AD-16
  in `docs/decisions.md`.
- Main fixes: profile writes can no longer be silent no-ops; a missing secret key no longer breaks
  the profile page; interest updates keep the old list on failure; email and reset links are no
  longer exchanged twice; logout always clears the local session; API calls time out after 20 s;
  `/terms` and `/privacy` pages added; public email endpoint rate limited; sign-up trigger no
  longer fails on out-of-range metadata.
- Checks after the fixes: backend type-check clean, frontend type-check clean, 39 backend tests,
  19 frontend tests, production build passes.

### 3.13 Documentation

- Home page account entry points updated to the real pages (`/register`, `/login`).
- Docs written: authentication, profiles, security, testing, database schema and ERD.
- `README.md` updated with the Phase 3 setup, routes and API.

## Phase 4 log

### 4.1 Inspection

- Read the whole project again. Found Phase 3 complete and no community tables at all.
- Wrote `docs/inspection/PHASE_4_INSPECTION.md` before any code, as the brief requires.

### 4.2 Database design

- Migration `0008`: four enums, category catalogue, `communities`, `community_memberships`,
  constraints (unique name in lower case, unique slug, unique member per community, approved rows
  always have a join date), 14 indexes.
- Migration `0009`: role helpers, member-count trigger, and eight `security definer` functions for
  creation and the membership state machine.
- Migration `0010`: grants and RLS. Clients can read communities, update ten columns as a manager,
  and read their own membership row. Nothing else.
- Migration `0011`: `community-avatars` (4 MB) and `community-covers` (8 MB), private, path
  `<community-id>/…`, read and write tied to the real community role.
- Migration `0012`: country and city lookups, the member list function, membership counts, public
  memberships of a member.
- Seed `0002`: the ten approved categories.

### 4.3 People discovery backend

- `modules/discovery`: routes, controller, service, repository, validation, types.
- Search across name, username, occupation, bio, city and country; filters for country, city and
  interests (any or all); sort by newest or A to Z; server-side paging; viewer excluded.
- Search text is cleaned of filter-syntax characters before it reaches PostgREST.
- Public profile endpoint with public-community memberships, and signed avatar URLs in one bulk
  call.
- `validateQuery` now stores the parsed values, so controllers never read raw query strings.

### 4.4 People discovery frontend

- `DiscoverPeople` with URL-based filters, result count, active filter chips, skeletons, empty and
  error states, and paging. `PublicProfile` with the privacy response for a hidden profile.
- Five components, one service, one style sheet.

### 4.5 to 4.12 Communities

- Backend `modules/communities` with 23 endpoints documented in `docs/api/COMMUNITY_API.md`.
- Pages: browse, create, details, edit, organiser dashboard, my communities.
- Components: card, grid, filters, search, header, members, requests, settings, avatar, image
  uploader.
- Every action calls a real endpoint. Destructive actions ask for confirmation.

### 4.13 Checks

- Backend type-check: pass. Frontend type-check: pass.
- Backend tests: 94 pass (30 new validation/error tests, 25 new route tests).
- Frontend tests: 31 pass (12 new).
- Production build: pass, 687 kB JS and 27 kB CSS; the chunk-size warning is the only output.
- Live API: health 200, every new route 401 without a token, forged token 401 `INVALID_TOKEN`.
- **Not run:** migrations, SQL functions, RLS, storage, any browser page.

### 4.15 Pre-review audit

- Checked every route against the service that calls it, every RPC name against its SQL function,
  and the client routes against the links.
- Fixed one real gap: `GET /api/communities?visibility=PRIVATE` (and `ALL`) could list a private
  community to any signed-in caller, although `docs/communities/COMMUNITY_PRIVACY.md` says the
  browse list cannot widen that way. The browse query now includes only the caller's own
  communities for those values, and the API doc says so.

### 4.14 Documentation

- `docs/discovery/*` (3), `docs/communities/*` (4), `docs/database/*` (2), `docs/api/*` (2),
  `docs/testing/PHASE_4_TEST_REPORT.md`, `docs/reports/PHASE_4_COMPLETION_REPORT.md`,
  `database/documentation/COMMUNITY_RELATIONSHIPS.md`.
- Decisions AD-17 to AD-23 added to `docs/decisions.md`.
- `README.md` updated: status, structure, setup steps, API table, routes, progress.

## Files added or changed

Backend: `config/supabase.ts`, `types/auth.ts`, `types/express.d.ts`,
`middleware/authenticate.ts`, `middleware/authorize.ts`, `middleware/validateRequest.ts`,
`utils/asyncHandler.ts`, `modules/auth/*`, `modules/profiles/*`, `routes/index.ts`,
`services/supabaseClient.ts`, tests, `package.json`.

Frontend: `services/supabase.ts`, `services/api.ts`, `types/index.ts`, `context/AuthContext.tsx`,
`features/auth/*`, `features/profiles/*`, `layouts/*`, `routes/*`, `components/ui/*`,
`components/feedback/*`, `pages/Dashboard.tsx`, `components/Navbar.tsx`, `App.tsx`, `main.tsx`,
`styles/{auth,forms,dashboard,profile}.css`, tests, `package.json`.

Database: `database/migrations/0001` to `0007`, `database/seeds/0001_interests.sql`,
`database/documentation/*`.

Phase 4 backend: `modules/discovery/*`, `modules/communities/*`, `utils/supabaseErrors.ts`,
`routes/index.ts`, `middleware/validateRequest.ts`, `types/express.d.ts`, two test files.

Phase 4 frontend: `features/discovery/*`, `features/communities/*`, `styles/discovery.css`,
`styles/communities.css`, `utils/formatDate.ts`, `routes/AppRoutes.tsx`, `layouts/DashboardLayout.tsx`,
`pages/Dashboard.tsx`, two test files.

Phase 4 database: `database/migrations/0008` to `0012`, `database/seeds/0002_community_categories.sql`,
`database/documentation/COMMUNITY_RELATIONSHIPS.md`.

## Outstanding work

1. Apply the relevant database seed files if seeded interests, community categories, or event
   categories are required; seeds were not part of the `0001`–`0029` migration batch.
2. **Run the Phase 4 RLS procedure** in `docs/database/PHASE_4_RLS_POLICIES.md` with two accounts,
   then fill in the acceptance table in `docs/testing/PHASE_4_TEST_REPORT.md`.
3. **Run the Phase 4 journey**: create a community, join an open one, request to join an approval
   one, approve, reject, leave, transfer ownership.
4. **Finish browser acceptance checks**: review the remaining `/admin` pages and mobile layouts.
5. **Set dashboard options**: Site URL, redirect URLs, confirm email, minimum password length 8,
   email templates.
6. Notifications are not included in migrations `0001`–`0029`; they remain future work.
7. Field-level profile privacy is not implemented. The reason and a design option are in
   `docs/profiles/PROFILE_PRIVACY.md`.
8. Only the public email endpoint has a rate limit. Add a general limiter before a public
   deployment.
9. Community deletion and private-community invitations are not built. Both are documented as out
   of Phase 4 scope.
10. Interest matching beyond 1000 link rows needs the SQL rewrite noted in
    `docs/database/PHASE_4_SCHEMA_CHANGES.md`.

## Phase 5 log

### 5.1 Inspection

- Read the whole project again. Found no events, attendee or connection tables.
- No `blocks` table exists. Phase 6 owns it.
- Wrote `docs/inspection/PHASE_5_INSPECTION.md`.

### 5.2 Database design

- Migration `0013`: enums, `event_categories`, `events`, `event_attendees`,
  constraints, indexes, generated `is_full` flag.
- Migration `0014`: permission helpers, attendee-count trigger, `create_event`,
  `cancel_event`, `rsvp_event` with a row lock, `cancel_rsvp`,
  `list_event_attendees`, country and city lookups.
- Migration `0015`: `connection_status` enum and `connection_requests` with a
  canonical pair and a partial unique index.
- Migration `0016`: `hidden_pair` compatibility hook, the request lifecycle,
  `connection_with`, `list_connections`, `list_connection_suggestions`.
- Migration `0017`: RLS and column grants, `event_meeting_link()`, a community
  change guard trigger.
- Migration `0018`: `event-posters` and `event-covers` private buckets.
- Seed `0003`: ten event categories.

### 5.3 Event backend

- `modules/events` with routes, controller, service, repository, validation and
  types. 12 endpoints under `/api/events`, plus
  `GET /api/communities/:id/events`.
- RSVP capacity is enforced in SQL with a row lock.

### 5.4 Event frontend

- Types and service in `features/events/`. Pages and components are deferred.

### 5.5 to 5.7 Connections

- `modules/connections` with 8 endpoints under `/api/connections`.
- Types and service in `features/connections/`. Pages and components are deferred.

### 5.8 to 5.10

- Backend type-check: pass. Frontend type-check: pass.
- Backend tests: 94 pass. Frontend tests: 31 pass.
- Database code not run: migrations not applied.
- Report: `docs/reports/PHASE_5_COMPLETION_REPORT.md`.

## Role-based access control

- Added migration `0028_role_based_access_control.sql`: canonical role and
  permission catalogs, database-checked permission functions, role assignment
  and audit history, account restrictions, and restrictive suspended-account
  read policies. Existing `user_roles` assignments remain the compatibility
  projection, including the legacy community-organiser role; signup now
  assigns the default `member` role.
- Added the admin API and frontend for user directory and profile management,
  role assignment/history, account status, custom role/permission management,
  and audit events. Route authorization and `/auth/me` use the database-loaded
  permission context.
- Protected the first Super Admin bootstrap as a database-owner-only action.
  Bootstrap and Super Admin assignment/suspension changes are serialized to
  prevent concurrent requests from removing the last active administrator.
- Added `database/tests/role_based_access_control_test.sql` and deployment
  instructions in `docs/roles/ROLE_BASED_ACCESS_CONTROL.md`.
- Validation after integration: type-check passed, backend tests passed (104),
  frontend tests passed (31), and the production build passed. Existing Vite
  dependency-option and bundle-size warnings remain.
- Migrations `0001`–`0029` have been applied to the connected Supabase project.
  The RBAC SQL test returned `RBAC database policy tests passed`; the first
  Super Admin bootstrap and a database-backed admin-permission check succeeded.
  The Phase 4 RLS procedure and broader live application checks remain pending.

## Phase 6 log

### 6.1 Inspection

- Wrote `docs/PHASE_6/01_SYSTEM_INSPECTION_AND_SECURITY_AUDIT.md`.
- Found no messaging, blocks, reports, moderation, notifications or audit tables.
- Found that `profiles` has a table-level update grant, so account status went
  into a separate table.
- Noted that Phase 5 client pages for events and connections are missing.

### 6.2 Database

- `0019` messaging schema, `0020` blocking, `0021` restrictions and audit,
  `0022` messaging functions, `0023` reporting schema, `0024` moderation
  functions, `0025` RLS, `0026` connection guards, `0027` moderation target.
- `0028` RBAC was added in the same repository by parallel work. It overrides
  `is_moderator` and `is_administrator` with permission checks and reuses the
  Phase 6 tables.

### 6.3 to 6.9 Backend and client

- Backend modules: `messaging`, `safety`, `moderation`. Middleware:
  `accountStatus.ts`. Discovery now hides blocked pairs.
- Client: messaging inbox and conversation, blocked members, my reports,
  moderation dashboard, queue, review and history. Block and report actions on
  member profiles and conversations. Navigation entries added.

### 6.10 to 6.18 Checks

- Backend type-check: pass. Frontend type-check: pass.
- Backend tests: 141 pass (16 new validation, 21 new route tests).
- Frontend tests: 35 pass (4 new). Frontend build: pass.
- Migrations not applied. No live RLS run. No browser review.

### 6.19 Documentation

- Fifteen documents in `docs/PHASE_6/` plus
  `docs/PHASE_6/VERIFICATION/rls_phase6.sql`.

### 6.20 Decision

- NOT READY FOR PHASE 7 until migrations are applied and the live checks run.

## RBAC, authorization and administration

### Database

- `0028_role_based_access_control.sql`: `roles`, `permissions`,
  `role_permissions`, `role_assignment_logs`; `user_roles` extension; seed
  roles and grants; RBAC functions; RLS; write guards; new-user `member`
  default.
- `0029_admin_overview.sql`: `role_management_overview()` and
  `role_management_active_restrictions()`.
- `database/tests/role_based_access_control_test.sql`: database security
  checks, including the new overview and restriction functions.

### Backend

- Admin module served at `/api/admin`. All routes use `authenticate()` and
  `authorizePermission()`. Added `/overview` and `/restrictions`.
- `authenticate()` loads the RBAC context and enforces suspension.
- `adminRoutes.test.ts`: 14 endpoints return 401 without a token.

### Frontend

- Admin pages: overview, users, verification, roles, permissions, account
  restrictions, audit log. Routes and navigation use the database permissions.
- Role and permission management moved out of the user page into their own
  pages.

### Checks

- Backend type-check: pass. Frontend type-check: pass.
- Backend tests: 155 pass (12 files). Frontend tests: 35 pass (5 files).
- Frontend build: pass.
- Migrations `0001`–`0029` applied; the RBAC database test passed. The first
  Super Admin bootstrap and authenticated overview permission check succeeded.
  The `/admin` overview rendered on desktop; mobile and remaining admin pages
  have not yet been reviewed.

### Documentation

- `docs/roles/ROLE_BASED_ACCESS_CONTROL.md` (architecture, hierarchy, matrix).
- `docs/roles/RBAC_IMPLEMENTATION_REPORT.md` (final report).

## Phase 7 log

### 7.1 Inspection and audit
- Wrote `docs/PHASE_7/PHASE_7_INITIAL_AUDIT.md`. Found no notification tables,
  service, email integration or notification UI; `RESEND_API_KEY` existed in
  config but was unused.

### 7.2 to 7.9 Backend, database, email and triggers
- Added migration `0030_phase7_notifications.sql` (notifications, preferences,
  email outbox, enums, indexes, RLS, column grants). **Not applied yet.**
- Added `backend/src/modules/notifications/*` and `backend/src/modules/email/*`:
  central `notify()`, preference checks, templates, dedupe, transactional
  outbox, Resend provider with retry/backoff, dispatcher script
  (`npm run emails:dispatch -w backend`).
- Mounted `/api/notifications` and `/api/notification-preferences`.
- Wired triggers into connections, communities, events, messaging, moderation
  and account status changes.
- Config: added `EMAIL_FROM` and `APP_BASE_URL` (backend only).

### 7.10 to 7.13 Frontend and tests
- Added notifications feature: bell with badge, recent dropdown, notifications
  page with filters/pagination, settings page, responsive CSS, routes and
  header link.
- Backend tests: 196 pass (16 files, 4 new Phase 7 files). Frontend tests: 39
  pass (6 files). Backend and frontend type checks pass. Frontend build passes.

### 7.14 Documentation
- Ten documents in `docs/PHASE_7/` plus
  `docs/PHASE_7/VERIFICATION/phase7_rls_verify.sql` and screenshot folders
  (empty, no browser available).

### 7.15 Status
- **NOT READY FOR PHASE 8**: migration `0030` has not been applied; live
  two-user RLS, integration journey, Resend delivery and responsive browser
  checks were not run. See `docs/PHASE_7/PHASE_7_COMPLETION_REPORT.md`.

## Messaging interface redesign

- Rebuilt the messaging page as a rail, conversation sidebar and main chat
  panel with responsive mobile navigation.
- Added favourite and archive controls, message reactions, verified-member
  search, conversation search, filters, new-conversation dialog, emoji picker,
  welcome screen and browser notification opt-in.
- Added migration `0049_messaging_interface_upgrade.sql`. **Not applied yet.**
- Backend type check, frontend type check, frontend build, backend tests
  (253) and frontend tests (50) pass.
- Live two-account, realtime RLS and browser visual checks were not run.
  See `docs/messaging/MESSAGING_INTERFACE_IMPLEMENTATION_REPORT.md`.

## Status updates repair

- Live check found migration `0050` was never applied: all status tables/RPCs
  return PostgREST `404`, and the `diaspora-status-media` bucket was missing.
- Created the private `diaspora-status-media` bucket on the live project and
  verified it by read-back.
- Added corrective migration `0051_status_visibility_and_schema_cache_fix.sql`:
  fixes `EXCEPT_SELECTED` visibility in `status_can_view()` and reloads the
  PostgREST schema cache.
- Added accurate status error classification, a readiness endpoint
  (`GET /api/statuses/readiness`) and a real Try Again flow; improved upload
  error messages.
- Type checks and status backend tests (17) pass. Migrations 0050 and 0051
  still need to be run in the Supabase SQL Editor. See
  `docs/reports/STATUS_UPDATES_REPAIR_REPORT.md`.

## Messaging delivery, permissions and realtime repair

- Live probe found migration `0049` was never applied: `conversation_members.is_favourite` and the favourite/archive/reaction RPCs are missing; `message_reactions` still has the 0040 `reaction` column and no `emoji` column. This explains the reaction load error and missing reaction realtime.
- Found one genuine block between two live accounts; that conversation correctly cannot send. Frontend showed a generic message for every `canSend = false`, so users could not tell a block from a privacy setting.
- Added migration `0053_messaging_delivery_permissions_realtime_repair.sql`: restores recipient privacy choices (removes 0045 force triggers), returns a `send_blocked_reason`, adds idempotent sends through `client_message_id`, returns the reason from conversation RPCs, and ensures realtime publication tables.
- Updated backend messaging types/repository/validation/controller/service and error messages; updated frontend conversation panel (separate message retry, accurate permission notices, realtime retry with backoff, retry-safe send key), messaging context realtime retry, and reaction emoji list.
- Backend/frontend type checks pass; focused backend messaging tests pass (57). Migrations `0049`, `0052` and `0053` still need to be run in the Supabase SQL Editor. Live two-account tests were not run. See `docs/messaging/MESSAGING_REPAIR_REPORT.md`.

## Navigation positioned at the top-left corner

- Moved the signed-in primary navigation trigger to the extreme top-left of the viewport. It is now fixed at `top: 0; left: 0`, matches the header height, uses the dark green navigation theme, and stays flush on all authenticated routes.
- The signed-in header now spans the full width and reserves the trigger width so the brand, notification bell and profile never overlap the button.
- The navigation drawer already opened from the left edge with full viewport height; mobile behaviour (scroll lock, route-close, focus trap, Escape close) is unchanged.
- The change is reversible: remove `data-navigation-placement="corner"` from the header in `DashboardLayout.tsx` to restore the original inline button.
- Frontend type check and production build pass. Browser visual checks at the requested sizes were not run because no browser is available in this environment.
