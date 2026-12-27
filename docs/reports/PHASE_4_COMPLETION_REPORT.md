# Phase 4 completion report

Project: Diaspora KE
Institution: Tom Mboya University — Group 1, The Originals
Phase: 4 — People Discovery and Community Management
Date: 27 December 2026

## 1. Executive summary

Phase 4 adds two modules to the existing application: people discovery and community management.
Both are built on the Phase 3 authentication, profiles and interests and add no second login or
profile system. The database gains five migrations and one seed. The API gains two modules with 28
endpoints. The client gains eight pages, thirteen components and two service files, wired into the
existing navigation.

The code compiles, the test suites pass (94 backend, 31 frontend) and the production build succeeds.
**The features have not been run against a live database.** The migrations are not applied, so every
database-level acceptance criterion stays `NOT TESTED`. No page was viewed in a browser. Section 10
lists exactly what is left.

## 2. Files created or changed

### Database

| File | State |
| --- | --- |
| `database/migrations/0008_community_schema.sql` | new |
| `database/migrations/0009_community_functions.sql` | new |
| `database/migrations/0010_community_rls.sql` | new |
| `database/migrations/0011_community_storage.sql` | new |
| `database/migrations/0012_discovery_functions.sql` | new |
| `database/seeds/0002_community_categories.sql` | new |
| `database/documentation/COMMUNITY_RELATIONSHIPS.md` | new |

### Backend

```text
backend/src/modules/discovery/
  discovery.routes.ts, discovery.controller.ts, discovery.service.ts,
  discovery.repository.ts, discovery.validation.ts, discovery.types.ts
backend/src/modules/communities/
  community.routes.ts, community.controller.ts, community.service.ts,
  community.repository.ts, community.validation.ts, community.types.ts
backend/src/utils/supabaseErrors.ts            (new)
backend/src/middleware/validateRequest.ts      (validateQuery now stores the parsed values)
backend/src/types/express.d.ts                 (validatedQuery)
backend/src/routes/index.ts                    (mounts /discovery and /communities)
backend/tests/phase4Validation.test.ts         (new)
backend/tests/phase4Routes.test.ts             (new)
```

### Frontend

```text
frontend/src/features/discovery/
  pages/DiscoverPeople.tsx, pages/PublicProfile.tsx
  components/PeopleCard.tsx, PeopleGrid.tsx, PeopleFilters.tsx, PeopleSearch.tsx,
             DiscoveryEmptyState.tsx
  services/discoveryService.ts, types.ts
  services/discoveryService.test.ts
frontend/src/features/communities/
  pages/DiscoverCommunities.tsx, CommunityDetails.tsx, CreateCommunity.tsx,
        EditCommunity.tsx, ManageCommunity.tsx, MyCommunities.tsx
  components/CommunityCard.tsx, CommunityGrid.tsx, CommunityFilters.tsx,
             CommunitySearch.tsx, CommunityHeader.tsx, CommunityMembers.tsx,
             MembershipRequests.tsx, CommunitySettings.tsx, CommunityAvatar.tsx,
             CommunityImageUploader.tsx
  services/communityService.ts, types.ts
  validation/communitySchemas.ts, validation/communitySchemas.test.ts
frontend/src/styles/discovery.css, styles/communities.css   (new)
frontend/src/utils/formatDate.ts                            (new)
frontend/src/routes/AppRoutes.tsx                           (eight routes)
frontend/src/layouts/DashboardLayout.tsx                    (navigation)
frontend/src/pages/Dashboard.tsx                            (real links replace "what comes next")
frontend/src/components/feedback/... (unchanged, reused)
```

### Documentation

`docs/inspection/PHASE_4_INSPECTION.md`, `docs/discovery/*` (3), `docs/communities/*` (4),
`docs/database/PHASE_4_SCHEMA_CHANGES.md`, `docs/database/PHASE_4_RLS_POLICIES.md`,
`docs/api/DISCOVERY_API.md`, `docs/api/COMMUNITY_API.md`,
`docs/testing/PHASE_4_TEST_REPORT.md`, this report, `docs/decisions.md` (AD-17 to AD-23),
`DEVELOPMENT_PROGRESS.md`, `README.md`.

## 3. People discovery

- Server-side search across name, username, occupation, biography, city and country.
- Country and city filters built from real data, with counts.
- Interest filters (any or all), up to eight, on the existing `interests` and `user_interests`
  tables.
- Sorting by newest or A to Z; no invented relevance score.
- Server-side pagination, 12 per page, with a total.
- Public profile page with privacy enforcement, public community memberships and signed avatar URLs.
- Private profiles and hidden members are excluded in the query, in RLS and in the response mapping.

## 4. Community management

- Create with a unique slug, a validated category and an atomic owner membership.
- Browse, search, filter and sort public communities; private ones stay unlisted.
- Details page with membership-aware actions.
- Open joining and approval-based joining, request cancellation, rejection, leaving and removal.
- Owner and organiser dashboard: request queue, member list with search, role changes, ownership
  transfer, settings and image management.
- My Communities with four groups: memberships, pending, managed, past.
- Logo and cover upload to two private buckets, with replacement and removal.

## 5. Database changes

- Four enums, one category catalogue, two tables, one trigger-maintained counter, two updated-at
  helpers.
- 16 SQL functions for role checks, the membership state machine, lookup lists and member lists.
- 14 indexes across both tables.
- Six RLS policies (communities select/update, memberships select, categories select, storage read
  and write).
- Two storage buckets with four policies each.

Details: `docs/database/PHASE_4_SCHEMA_CHANGES.md`.

## 6. API

28 endpoints under `/api/discovery` (5) and `/api/communities` (23). Every one is documented in
`docs/api/DISCOVERY_API.md` and `docs/api/COMMUNITY_API.md`, including error codes.

## 7. Frontend

Eight pages, thirteen components, two services, two style sheets. All buttons call a real endpoint:
join, cancel, leave, approve, reject, promote, demote, remove, transfer, upload, remove image, save
settings, search, filter, page.

## 8. Security review

| Control | Where |
| --- | --- |
| Token verification | `authenticate()` on both routers |
| Verified email for writes | `requireVerifiedEmail()` on every write route |
| Identity from token only | Functions use `auth.uid()`; body schemas reject unknown fields |
| Role checks | `community_role()` / `can_manage_community()` inside the functions |
| No self-approval | `review_membership` raises `CANNOT_REVIEW_OWN` |
| No orphaned owner | `leave_community` refuses; transfer is owner-only |
| RLS | Always on; no insert/update policy on memberships |
| Column grants | Community PATCH cannot touch `member_count`, `created_by`, `slug` |
| Storage | Path `<community-id>/…`, checked against the real role in the policy |
| Error leakage | `mapPhaseError` maps codes to safe messages; unknown function text is not echoed |
| Secrets | Service role key stays on the server; Phase 4 reads need only the publishable key |

## 9. Testing

| Check | Result |
| --- | --- |
| Backend type-check | pass |
| Frontend type-check | pass |
| Backend tests | 94 pass |
| Frontend tests | 31 pass |
| Production build | pass (687 kB JS) |
| API start and route guard | pass (live `curl`) |
| Live database, RLS, storage | **not run** |
| Browser review | **not done** |

## 10. Outstanding work

1. **Apply migrations 0008–0012 and the category seed.** The database password, or
   `SUPABASE_SERVICE_ROLE_KEY`, is still missing.
2. **Run the RLS procedure** with two accounts and fill in the tables in
   `docs/database/PHASE_4_RLS_POLICIES.md`.
3. **Run the membership journey** end to end: create, join, request, approve, leave, transfer.
4. **Look at the pages** at desktop and mobile width. The layout, the filter sidebar and the tabs
   were written but never seen.
5. **Decide on community deletion and invitations.** Both are out of Phase 4 scope and documented
   as such.
6. **Interest matching beyond 1000 link rows** needs the SQL rewrite noted in
   `docs/database/PHASE_4_SCHEMA_CHANGES.md`.

## 11. Phase 5 readiness

The architecture is ready for Phase 5 (Events and Connections): community membership, roles and
`is_community_member()` give events a real audience, and the discovery module gives connections a
place to start.

Phase 4 is **not** stable yet. No database code has been executed. Per the brief, Phase 5 must not
start until items 1 to 4 above are done and the acceptance table in
`docs/testing/PHASE_4_TEST_REPORT.md` has been updated with real results.
