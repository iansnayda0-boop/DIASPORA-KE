# Development progress

Last update: 27 December 2026

## Phases

| Phase | State |
| --- | --- |
| 1 – Foundation | Complete |
| 2 – Database foundation | Never built separately; created piece by piece in Phases 3 and 4 |
| 3 – Authentication and profiles | Code complete and audited, **live verification blocked**: migrations not applied, secret key missing |
| 4 – Discovery and communities | Code complete and checked (types, tests, build, route guards). **Database work not run**: migrations 0008–0012 not applied |
| 5 to 8 | Not started |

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

1. **Apply migrations 0001–0012 and both seeds to the Supabase project.** The secret key or the
   database password is still missing. Without this, nothing that touches Postgres, Auth or Storage
   has been exercised.
2. **Run the RLS procedure** in `docs/database/PHASE_4_RLS_POLICIES.md` with two accounts, then fill
   in the acceptance table in `docs/testing/PHASE_4_TEST_REPORT.md`.
3. **Run the Phase 4 journey**: create a community, join an open one, request to join an approval
   one, approve, reject, leave, transfer ownership.
4. **Look at the pages in a browser**, desktop and mobile. No Phase 3 or Phase 4 page has been seen.
5. **Set dashboard options**: Site URL, redirect URLs, confirm email, minimum password length 8,
   email templates.
6. Later Phase 2 tables are still missing: events, connections, messages, blocks, reports,
   notifications. They belong to Phases 5 to 7.
7. Field-level profile privacy is not implemented. The reason and a design option are in
   `docs/profiles/PROFILE_PRIVACY.md`.
8. Only the public email endpoint has a rate limit. Add a general limiter before a public
   deployment.
9. Community deletion and private-community invitations are not built. Both are documented as out
   of Phase 4 scope.
10. Interest matching beyond 1000 link rows needs the SQL rewrite noted in
    `docs/database/PHASE_4_SCHEMA_CHANGES.md`.
