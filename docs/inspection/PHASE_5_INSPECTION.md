# Phase 5 inspection report

Project: Diaspora KE
Phase: 5 — Event Management and Connections Management
Date: 27 December 2026

This report records what the repository actually contains before Phase 5 code was
written. Every statement below comes from reading the files, not from the phase
brief.

## 1. What already exists

### 1.1 Backend

| Area | Files | State |
| --- | --- | --- |
| App | `app.ts`, `server.ts`, `routes/index.ts` | Phase 1, working |
| Health | `routes/health.routes.ts` | Working |
| Config | `config/env.ts`, `config/supabase.ts` | Three clients: auth, user-scoped, admin |
| Middleware | `authenticate.ts`, `authorize.ts`, `validateRequest.ts`, `errorHandler.ts`, `rateLimit.ts` | Working |
| Auth module | `modules/auth/*` | me, status, resend |
| Profiles | `modules/profiles/*` | me, patch, privacy, avatar, by id, interests |
| Discovery | `modules/discovery/*` | 5 endpoints (Phase 4) |
| Communities | `modules/communities/*` | 23 endpoints (Phase 4) |
| Shared utils | `apiResponse.ts`, `AppError.ts`, `asyncHandler.ts`, `supabaseErrors.ts` | Working |

The module shape is always the same: `*.routes.ts`, `*.controller.ts`,
`*.service.ts`, `*.repository.ts`, `*.validation.ts`, `*.types.ts`. The service
calls Supabase with `createUserClient(accessToken)`, so RLS applies to every
query. There is no repository mock and no test reaches a database.

### 1.2 Database

Migrations `0001` to `0012` exist:

| File | Content |
| --- | --- |
| 0001 | Enums and extensions |
| 0002 | `profiles` (visibility, discoverable, avatar path) |
| 0003 | `user_roles`, role helpers |
| 0004 | `interests`, `user_interests` |
| 0005 | Profile triggers, `DIASPORA_MEMBER` on sign-up |
| 0006 | RLS for profiles, roles, interests |
| 0007 | `profile-avatars` bucket |
| 0008 | `community_categories`, `communities`, `community_memberships` |
| 0009 | Community functions, counters, membership state machine |
| 0010 | Community RLS and column grants |
| 0011 | `community-avatars`, `community-covers` buckets |
| 0012 | Discovery lookup and member-list functions |

Seeds: `0001_interests.sql`, `0002_community_categories.sql`.

**There is no events table, no attendee table and no connection table.** A grep
for `events`, `event_attendees`, `connection_requests` and `blocks` in
`database/` returns nothing. Phase 2 was never built as one step; its remaining
tables belong to Phases 5 to 7.

**There is no `blocks` table.** Phase 6 owns it. Phase 5 therefore defines one
small compatibility point and adds no blocking feature (see section 4).

### 1.3 Frontend

- Features: `auth`, `profiles`, `discovery`, `communities`. Each feature has
  `pages/`, `components/`, `services/`, and often `validation/`.
- Services call `apiRequest` from `services/api.ts` (20 s timeout, typed
  `ApiError`, shared envelope).
- Client Supabase (`services/supabase.ts`) is used only for auth and for storage
  uploads into a private bucket.
- Routes: `routes/AppRoutes.tsx`, guarded by `ProtectedRoute` (signed in) and
  `ProtectedRoute requireVerified` (signed in and email confirmed).
- Navigation: `layouts/DashboardLayout.tsx`, a plain list of `NavLink`s.
- Design: plain CSS files in `styles/`, shared classes `.card`, `.btn`,
  `.page-heading`, `.chip`, `.discovery-layout`, `.pagination`, `.skeleton-grid`.

## 2. Reusable parts for Phase 5

| Need | Reuse |
| --- | --- |
| Login and token | `authenticate()`, `requireVerifiedEmail()` |
| Validation | `validateBody`, `validateParams`, `validateQuery` with Zod |
| Errors | `AppError`, `errorHandler`, `mapPhaseError` |
| Identity | `AuthenticatedUser` (`id` from the verified token, never the body) |
| Structured data | `community_categories` pattern: catalogue table plus a foreign key |
| Images | Private bucket, `<entity-id>/<file>` path, signed URLs via `signPaths` |
| Community permission | `public.can_manage_community(uuid)`, `public.community_role(uuid)` |
| Member list | `public.list_community_members(...)` shape |
| Pagination | `page`, `limit`, `hasMore` / `totalPages` conventions |
| Styles | `.card`, `.btn`, `.chip-list`, `.page-heading`, `.pagination` |

## 3. Missing functionality for Phase 5

1. Event identity, images, privacy, capacity and lifecycle in the database.
2. RSVP storage with atomic capacity enforcement.
3. Connection requests with a canonical pair and duplicate prevention.
4. Event and connection REST modules.
5. Event and connection pages, filters, forms and navigation entries.
6. An RLS test script with several identities.
7. Phase 5 documentation and decisions.

## 4. Security concerns found

| Concern | Decision |
| --- | --- |
| Concurrency | RSVP runs inside one function that locks the event row (`for update`) before it counts. Two requests cannot both pass the capacity test. |
| Duplicate connections | A generated `pair_low`/`pair_high` column pair plus a partial unique index on active statuses. A → B and B → A collide in the database, not in the browser. |
| Self-connection | `check (sender_id <> recipient_id)` plus a function check. |
| Event permission | `organizer_id` is never accepted from the body. Community events are checked with `can_manage_community()` on every write, so a demoted organiser loses access at once. |
| Private meeting links | Returned only to managers and attendees. `GET /api/events/:id` leaves them out for everyone else. |
| Capacity | Never checked in the browser. The database function is the only path that creates a GOING row. |
| Blocking | No table exists. `public.hidden_pair()` and `backend/src/services/safety.ts` return `false` and are the single place Phase 6 extends. Documented in `docs/security/PHASE_5_SECURITY.md`. |
| Notifications | No engine exists. Phase 5 writes no notification rows and documents the missing behaviour. |
| Audit | No audit table exists. Phase 5 logs important changes with `console.info` and documents the gap. |

## 5. Conflicts and risks

- The databases of the project are **not applied**: no migration has ever run.
  Phase 5 migrations are written and indexed the same way, but their execution
  is blocked by the same missing credentials as Phases 3 and 4.
- `AGENTS`-style rules require honest reporting, so Phase 5 stays "code
  complete, live checks blocked" until migrations run.
- The events table needs a category catalogue. A second free-text category field
  would duplicate the community category design, so Phase 5 uses a catalogue
  table plus a foreign key.
- `communities.member_count` is trigger-maintained. Events get the same pattern
  with `attendee_count`, never written by a client.

## 6. Plan

| Stage | Work |
| --- | --- |
| 5.2 | Migrations `0013` (event schema), `0014` (event functions), `0015` (connection schema and functions), `0016` (RLS), `0017` (storage). Seed `0003` with ten event categories. |
| 5.3 | `modules/events`: routes, controller, service, repository, validation, types. |
| 5.4 | Event pages and components, routes, navigation. |
| 5.5 | RSVP endpoints and attendee management, atomic capacity in SQL. |
| 5.6 | `modules/connections` with the canonical pair and request lifecycle. |
| 5.7 | Connection pages and components. |
| 5.8 | Cross-module links: community events, profile connection button, dashboard. |
| 5.9 | Backend and frontend tests, type-checks, build, regression check. |
| 5.10 | Documentation, RLS test script, completion report. |
