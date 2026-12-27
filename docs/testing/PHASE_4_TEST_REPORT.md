# Phase 4 test report

Date: 27 December 2026
Environment: Windows, Node v26.15.1, Git Bash. Supabase project exists but the Phase 4 migrations
are **not applied** and the secret key is still missing.

## 1. What was run

| Check | Command | Result |
| --- | --- | --- |
| Backend type-check | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | pass, 0 errors |
| Frontend type-check | `./node_modules/.bin/tsc --noEmit` | pass, 0 errors |
| Backend tests | `npm test` in `backend` | **94 passed** (7 files) |
| Frontend tests | `npm test` in `frontend` | **31 passed** (4 files) |
| Frontend build | `npm run build` in `frontend` | pass, 687 kB JS / 27 kB CSS, chunk-size warning only |
| API start | `npm run dev` in `backend` | starts on port 5000 |
| Live route check | `curl` against `http://localhost:5000` | see section 3 |

New test files:

- `backend/tests/phase4Validation.test.ts` (30 tests): query schemas, search-term cleaning,
  community validation, role and decision rules, error mapping (duplicate name, missing table,
  raised function messages, unlisted message not echoed).
- `backend/tests/phase4Routes.test.ts` (25 tests): all 23 Phase 4 routes exist and return
  `401 MISSING_TOKEN` without a token; a forged token stops at `503 SUPABASE_NOT_CONFIGURED`; the
  health check still works.
- `frontend/src/features/communities/validation/communitySchemas.test.ts` (6 tests).
- `frontend/src/features/discovery/services/discoveryService.test.ts` (6 tests): query building for
  both features.

## 2. What these tests do not cover

The backend test environment has no Supabase project (`tests/setup.ts` clears the keys), by design,
so no test reaches a database. Therefore:

- RLS policies were not executed.
- The SQL functions were not executed.
- Storage policies were not executed.
- No migration was applied to the real project.
- No browser was available, so no page was seen.

The SQL files were reviewed by reading them, not by running them. That is weaker than a test and is
recorded here as such.

## 3. Live API check

| Request | Status | Body |
| --- | --- | --- |
| `GET /api/health` | 200 | `supabase: true` |
| `GET /api/discovery/people` | 401 | `MISSING_TOKEN` |
| `GET /api/communities` | 401 | `MISSING_TOKEN` |
| `GET /api/communities/me` | 401 | `MISSING_TOKEN` |
| `GET /api/communities/categories` | 401 | `MISSING_TOKEN` |
| `GET /api/communities` with a forged token | 401 | `INVALID_TOKEN` |

This proves the routes are mounted and the token guard runs. It does not prove any database
behaviour. The server was stopped after the check.

## 4. Acceptance criteria

`PASS` means observed. `NOT TESTED` means the code exists but no real run has happened.

### People discovery

| ID | Requirement | State | Reason |
| --- | --- | --- | --- |
| DISC-01 | Discover permitted members | NOT TESTED | Needs applied migrations and two accounts |
| DISC-02 | Search by name or username | NOT TESTED | Query built and unit-tested; no live data |
| DISC-03 | Filter by country | NOT TESTED | Filter sent; SQL function not run |
| DISC-04 | Filter by city | NOT TESTED | Same |
| DISC-05 | Filter by interests | NOT TESTED | Same |
| DISC-06 | Multiple filters together | NOT TESTED | Query builder test only |
| DISC-07 | Pagination | NOT TESTED | `range` query not executed |
| DISC-08 | View accessible public profiles | NOT TESTED | Endpoint guarded only |
| DISC-09 | Private profiles protected | NOT TESTED | RLS not executed |
| DISC-10 | Discoverability enforced | NOT TESTED | RLS and filter not executed |

### Communities

| ID | Requirement | State | Reason |
| --- | --- | --- | --- |
| COMM-01 | Create communities | NOT TESTED | `create_community` not run |
| COMM-02 | Creator becomes owner | NOT TESTED | Same |
| COMM-03 | Browse permitted communities | NOT TESTED | |
| COMM-04 | Search communities | NOT TESTED | |
| COMM-05 | Filter communities | NOT TESTED | |
| COMM-06 | View permitted details | NOT TESTED | |
| COMM-07 | Join open communities | NOT TESTED | |
| COMM-08 | Request membership | NOT TESTED | |
| COMM-09 | Cancel pending request | NOT TESTED | |
| COMM-10 | Organisers approve | NOT TESTED | |
| COMM-11 | Organisers reject | NOT TESTED | |
| COMM-12 | Members leave | NOT TESTED | |
| COMM-13 | Owners and organisers manage | NOT TESTED | |
| COMM-14 | Owners manage roles | NOT TESTED | |
| COMM-15 | Unauthorized role changes rejected | NOT TESTED | Function not run |
| COMM-16 | Ownership cannot be orphaned | NOT TESTED | Function not run |
| COMM-17 | Users view their communities | NOT TESTED | |
| COMM-18 | Images managed securely | NOT TESTED | Buckets not created |

### Security

| ID | Requirement | State | Reason |
| --- | --- | --- | --- |
| SEC-01 | Discovery respects privacy | NOT TESTED | RLS not executed |
| SEC-02 | RLS protects private records | NOT TESTED | Policies not executed |
| SEC-03 | Users cannot change another profile | PASS | Phase 3 policy, unchanged; route tests still pass |
| SEC-04 | No self-approval | NOT TESTED | `review_membership` not run |
| SEC-05 | Members cannot manage communities | NOT TESTED | |
| SEC-06 | No unauthorized membership writes | PASS (route level) | No client insert/update/delete policy exists; the API has no such route |
| SEC-07 | Storage follows community role | NOT TESTED | Buckets not created |
| SEC-08 | Constraints stop duplicate memberships | NOT TESTED | Unique constraint not executed; file reviewed |

### Quality assurance

| ID | Requirement | State |
| --- | --- | --- |
| QA-01 | Discovery tests run | PASS (unit and route level only) |
| QA-02 | Community tests run | PARTIAL (validation and route level only) |
| QA-03 | Membership workflow tests run | FAIL (no database) |
| QA-04 | Security tests run | FAIL (no database) |
| QA-05 | Frontend builds | PASS |
| QA-06 | Backend starts | PASS |
| QA-07 | Migrations verified | FAIL (not applied) |
| QA-08 | Documentation complete | PASS |

## 5. Next actions to move the not-tested rows

1. Print the secret key into `backend/.env` as `SUPABASE_SERVICE_ROLE_KEY`, or run the SQL by hand
   in the SQL editor.
2. Apply `0008`–`0012`, then `seeds/0002_community_categories.sql`.
3. Register two accounts with confirmed emails.
4. Run the procedure in `docs/database/PHASE_4_RLS_POLICIES.md` and fill in the table.
5. Walk through `/discover`, `/communities`, `/communities/new`, `/communities/me` in a browser at
   desktop and mobile width.

Until then, Phase 4 must not be reported as stable.
