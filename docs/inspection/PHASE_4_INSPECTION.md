# Phase 4 — technical inspection report

Date: 27 December 2026
Scope: Stage 4.1 of the Phase 4 brief. No code was written before this report.

## 1. Current project structure

```text
DIASPORA/
├── backend/            Express 4 + TypeScript API (npm workspace)
│   ├── src/
│   │   ├── config/     env.ts, supabase.ts (auth / user / admin clients)
│   │   ├── middleware/ authenticate, authorize, validateRequest, rateLimit, errorHandler
│   │   ├── modules/    auth, profiles
│   │   ├── routes/     health.routes.ts, index.ts
│   │   └── utils/      apiResponse, AppError, asyncHandler
│   └── tests/          39 tests (Vitest + Supertest)
├── frontend/           React 18 + TypeScript + Vite (npm workspace)
│   └── src/
│       ├── components/ feedback, ui, Navbar, Footer
│       ├── context/    AuthContext
│       ├── features/   auth, profiles
│       ├── layouts/    SiteLayout, DashboardLayout, AuthLayout
│       ├── routes/     AppRoutes, ProtectedRoute, PublicRoute
│       ├── services/   api.ts, supabase.ts
│       └── styles/     global, auth, forms, dashboard, profile, home, navbar, footer
├── database/
│   ├── migrations/     0001 … 0007
│   ├── seeds/          0001_interests.sql
│   └── documentation/  ERD, DATABASE_SCHEMA, SECURITY_POLICIES
├── docs/               decisions, api, auth, profiles, security, testing
└── DEVELOPMENT_PROGRESS.md, README.md
```

## 2. Database readiness

| Item | State |
| --- | --- |
| Supabase project | Exists (`kzssijwxakagqervpids.supabase.co`), keys in `backend/.env` and `frontend/.env` |
| Migrations applied | **No.** The REST API answers `PGRST205` (table not found) for `profiles` |
| Secret key (`SUPABASE_SERVICE_ROLE_KEY`) | **Missing.** Only the publishable key is present |
| Tables present in the migrations | `profiles`, `user_roles`, `interests`, `user_interests` |
| Storage buckets | `profile-avatars` (created by migration 0007, private) |

`communities` and `memberships` **do not exist**. Phase 2 was never built, so Phase 4 must
create them inside numbered migrations 0008 onward. No other Phase 4 table exists either.

## 3. Existing profile and interest schema (Phase 3)

- `public.profiles`: `id`, `user_id` (unique, FK `auth.users`), `full_name`, `username` (unique,
  lower case), `country_of_residence`, `city_of_residence`, `bio`, `occupation`, `avatar_path`,
  `profile_visibility` (`PUBLIC|MEMBERS|PRIVATE`), `discoverable`, `created_at`, `updated_at`.
  Check constraints on every text length and on the avatar path shape.
- `public.interests`: `id`, `slug`, `name`.
- `public.user_interests`: `(user_id, interest_id)` primary key.
- Index `profiles_discovery_idx` already covers `(country_of_residence, city_of_residence)` for
  discoverable, non-private rows. Phase 4 reuses it.

Useful for discovery: `discoverable`, `profile_visibility`, the location columns, `username`,
`full_name`, `bio`, `occupation`. Interests can be matched through `user_interests`.

Missing for discovery: trigram or text indexes for partial-name search. At the current data size
`ILIKE` with the existing partial index is enough; a `pg_trgm` index is noted as a future step.

## 4. Existing community-related schema

None. No categories table, no communities, no memberships, no community storage buckets, no
community functions. Nothing to reuse and nothing that conflicts with the plan below.

## 5. Authentication integration status

- Backend: `authenticate()` verifies the Supabase access token with `auth.getUser` and attaches
  `req.auth` (`id`, `email`, `emailVerified`, `role`, `accessToken`).
- `requireVerifiedEmail()` blocks unverified accounts on profile writes.
- `authorize()` / `authorizeAtLeast()` implement the app-role checks (`DIASPORA_MEMBER` and up).
- User-scoped Supabase client (`createUserClient`) means **every query runs under RLS**.
- Frontend: `AuthContext` holds the session, `/auth/me` view and own profile; `apiRequest(path,
  { auth: true })` adds the token. `ProtectedRoute` guards pages, `requireVerified` gates writes.
- Response envelope: `{ success, message, data }` and `{ success, message, code, details? }`.

Phase 4 must reuse all of this. No new auth system, no token parsing in controllers.

## 6. Existing security policies

- RLS is on for all four Phase 3 tables, with read policies for own / PUBLIC / MEMBERS profiles
  and a strict owner-only update policy.
- `user_roles` has a read-own policy only: clients cannot change a role.
- `user_interests` allows inserts and deletes only for the owner.
- Storage `profile-avatars` is private, path `<user-id>/<file>`, with four owner policies plus a
  read policy for visible profiles.

Gaps for Phase 4: no policies exist for communities, memberships or community images. Discovery
also needs a safe way to return profile rows to signed-in members only, and to return countries
and cities without exposing private profiles.

## 7. Missing components

Backend: `modules/discovery/*`, `modules/communities/*`, routes, validation, tests.

Frontend: `features/discovery/*`, `features/communities/*`, routes, navigation entries, styles.

Database: community enums, categories catalogue, `communities`, `community_memberships`,
constraints, indexes, counter trigger, role-helper functions, transactional RPCs, RLS policies,
two storage buckets with policies, discovery lookup functions, category seed.

Documentation: everything listed in section 28 of the brief.

## 8. Required migrations

| File | Purpose |
| --- | --- |
| `0008_community_schema.sql` | Enums, category catalogue table, `communities`, `community_memberships`, constraints, indexes |
| `0009_community_functions.sql` | `slugify`, role helpers, member-count trigger, `create_community`, `join_community`, `review_membership`, `set_member_role`, `remove_member`, `leave_community`, `cancel_membership_request`, `transfer_community_ownership` |
| `0010_community_rls.sql` | Grants and RLS policies for communities and memberships |
| `0011_community_storage.sql` | `community-avatars` and `community-covers` buckets plus policies |
| `0012_discovery_functions.sql` | Country/city lookup functions, member list function, membership counts, public memberships of a member |
| `seeds/0002_community_categories.sql` | The ten approved categories |

## 9. Required dependencies

None. The stack already has Express, Zod, Supabase JS, React, React Router, React Hook Form,
lucide-react and Vitest in both packages. Phase 4 adds no package.

## 10. Architectural decisions taken for Phase 4

1. **Community writes that must be atomic use PostgreSQL functions.** `create_community` inserts
   the community and the OWNER membership in one transaction. It reads `auth.uid()`, so a
   client cannot supply `created_by`.
2. **Membership workflow functions own the state machine.** Join, review, role change, removal,
   leaving, cancellation and transfer are functions, so the rules (no self-approval, no orphaned
   owner) hold even if the API is bypassed with a user token.
3. **RLS stays on.** The API uses the user-scoped client for reads and simple updates, and calls
   the functions for the state machine. No `DISABLE ROW LEVEL SECURITY` anywhere.
4. **`member_count` is a real counter.** A trigger recomputes it from approved rows after every
   membership change. It is never a frontend number.
5. **Private communities are unlisted.** They do not appear in browse or search. A member can
   open one by direct link and see the summary; the member list and images need membership.
   Joining follows the join policy. This is documented in `docs/communities/COMMUNITY_PRIVACY.md`.
6. **Sorting is honest.** Recent, alphabetical and most-members. `member_count` is a measured
   number, so "most members" is not a fabricated score. No relevance score is offered; the brief
   allows this and the reason is in `docs/discovery/SEARCH_AND_FILTERS.md`.
7. **Search is server-side.** Filters, ordering and pagination run in PostgREST queries or in the
   SQL functions. The browser never receives the whole table.

## 11. Implementation strategy

Follow the brief stage by stage: 4.3 discovery backend, 4.4 discovery frontend, 4.5 community
database, 4.6 creation, 4.7 discovery, 4.8 details, 4.9 membership, 4.10 dashboard, 4.11 images,
4.12 My Communities, 4.13 tests, 4.14 documentation, 4.15 review. Type-check, test and build after
each backend and frontend block.

## 12. Blocker carried from Phase 3

The migrations are not applied and the secret key is missing. That means no live database test is
possible yet. Phase 4 code and unit/HTTP tests are written and run; live RLS and storage checks stay
marked `NOT TESTED` until the migrations run. The report must not claim otherwise.
