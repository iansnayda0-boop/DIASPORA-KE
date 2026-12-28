# Phase 6 — Security and RLS testing

## 1. What was run in this environment

| Check | Command | Result |
| --- | --- | --- |
| Backend type-check | `cd backend && npm run typecheck` | pass |
| Frontend type-check | `cd frontend && npm run typecheck` | pass |
| Backend tests | `cd backend && npm test` | 141 passed in 11 files |
| Frontend tests | `cd frontend && npm test` | 35 passed in 5 files |
| Frontend build | `cd frontend && npm run build` | pass |

Phase 6 tests added: `backend/tests/phase6Validation.test.ts` (16 tests) and
`backend/tests/phase6Routes.test.ts` (21 tests).

The route test proves that each Phase 6 endpoint exists and returns 401 without
a token. It does not reach the database.

## 2. What could not be run

There is no configured Supabase project on this machine and no applied
migration, so these checks are **NOT TESTED**:

- live RLS isolation;
- live conversation and message privacy;
- block enforcement in a live database;
- reporter confidentiality in a live database;
- moderator permission enforcement in a live database;
- multi-account end-to-end scenarios;
- browser and responsive checks.

No result in this document claims otherwise.

## 3. Script for the live checks

`docs/PHASE_6/VERIFICATION/rls_phase6.sql` runs eight checks with separate
identities (A, B, C, moderator D). It needs real account ids and an existing
conversation between A and B. Each test runs in a transaction and ends with
`ROLLBACK`.

## 4. Security test matrix (to run after migration)

### Messaging

| # | Test | Expected |
| --- | --- | --- |
| M1 | A reads own conversation | allowed |
| M2 | C reads A/B conversation | not returned |
| M3 | C calls `list_messages` | `NOT_A_PARTICIPANT` |
| M4 | C posts to A/B conversation | 403 |
| M5 | A sends with `senderId` in the body | 400 (strict schema) |
| M6 | A marks B's read state | no such endpoint; read only updates the caller |
| M7 | A creates a second conversation with B | same conversation id returned |
| M8 | A sends 4001 characters | 400 |
| M9 | A sends 31 messages in a minute | 429 |
| M10 | B blocks A; A sends | 403 `BLOCKED` |
| M11 | Suspend A; A sends | 403 `ACCOUNT_SUSPENDED` |
| M12 | Search server logs for message text | no match |

### Blocking

| # | Test | Expected |
| --- | --- | --- |
| B1 | A blocks A | 400 `CANNOT_BLOCK_SELF` |
| B2 | A blocks B twice | 409 `ALREADY_BLOCKED` |
| B3 | C unblocks A's block on B | 404 `NOT_BLOCKED` |
| B4 | C reads A's block list | empty |
| B5 | B sends a connection request to A | 403 `BLOCKED` |
| B6 | A sends a connection request to B | 403 `BLOCKED` |
| B7 | A opens a new conversation with B | 403 `BLOCKED` |
| B8 | A unblocks B; A checks old connection | `REMOVED`, not restored |

### Reporting

| # | Test | Expected |
| --- | --- | --- |
| R1 | A reports B with a forged `reporter_id` | 400 (strict schema) |
| R2 | A reports a random uuid | 404 `TARGET_NOT_FOUND` |
| R3 | A reports B twice | 409 `ALREADY_REPORTED` |
| R4 | B reads A's report | not returned |
| R5 | B's notifications/comments | no reporter name |
| R6 | C calls `report_evidence` | no rows |
| R7 | A reports a message from a conversation A is not in | 403 |
| R8 | A reports own message | 400 |
| R9 | Report `OTHER` with 5 characters | 400 |

### Moderation

| # | Test | Expected |
| --- | --- | --- |
| D1 | Member calls `/api/moderation/reports` | 403 |
| D2 | Community organiser calls it | 403 |
| D3 | Moderator calls it | 200 |
| D4 | Moderator edits audit_events | denied (no grant) |
| D5 | Moderator reviews own report | 403 `CANNOT_REVIEW_OWN_REPORT` |
| D6 | Moderator changes `PENDING` to `ACTION_TAKEN` directly | 409 `INVALID_STATUS_TRANSITION` |
| D7 | Moderator sets `SUSPEND_ACCOUNT` | restriction row + audit row |
| D8 | Suspended member calls a write | 403 |
| D9 | Member tries to revoke a restriction | 403 |
| D10 | Moderator reads an unrelated conversation | not returned |

## 5. Threat notes

- **Direct PostgREST writes**: no Phase 6 table has an insert, update or delete
  grant for `authenticated`, so a direct client write fails.
- **RPC bypass**: every write function re-checks membership, role, block and
  restriction itself.
- **Role escalation**: roles are unchanged by Phase 6. RBAC migration `0028` is
  the only role writer.
- **Message text in logs**: the API logs only the error code and message from
  PostgreSQL, never the request body for messages. The error handler logs
  unexpected errors without the payload.
- **In-memory rate limit**: it resets on restart and is per process. This is
  recorded as an issue for a multi-instance deployment.
