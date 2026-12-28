# Phase 6 — System inspection and security audit

Diaspora KE — Group 1, The Originals — Tom Mboya University
Date: 28 December 2026
Author: engineering review, Stage 6.1

## 1. Purpose

This document records the state of the project before Phase 6 work starts. It
lists what exists, what is missing, which security gaps exist and what Phase 6
must add. Nothing in section 9 is guessed: each finding names the file or
migration that shows it.

## 2. Repository layout

```
backend/    Express + TypeScript (ESM, .js import suffixes), Zod v4
frontend/   React + TypeScript + Vite, React Router
database/   PostgreSQL migrations 0001..0018, seeds, documentation
docs/       Inspection, database, security, testing and report documents
```

The database is Supabase PostgreSQL. The client talks to the API with a Bearer
access token. The client also reads storage and some RLS-protected tables with
the publishable key.

## 3. Current application architecture

### Backend

- `backend/src/app.ts` sets up Express, JSON body limits, CORS, routes and the
  error handler.
- `backend/src/routes/index.ts` mounts `/api/health`, `/auth`, `/profiles`,
  `/interests`, `/discovery`, `/communities`, `/events`, `/connections`.
- Each module has the same files: `*.types.ts`, `*.validation.ts`,
  `*.repository.ts`, `*.service.ts`, `*.controller.ts`, `*.routes.ts`.
- `authenticate()` verifies the JWT with Supabase Auth and attaches
  `{ id, email, emailVerified, role, accessToken }` to `request.auth`. The role
  is read from `public.user_roles` through the user's own token.
- `requireVerifiedEmail()` blocks writes for unverified email addresses.
- `authorize(...roles)` and `authorizeAtLeast(role)` enforce role ranks:
  `VISITOR < DIASPORA_MEMBER < COMMUNITY_ORGANISER < MODERATOR < ADMINISTRATOR`.
- `validateBody`, `validateParams` and `validateQuery` return field errors.
- `rateLimit()` is an in-memory fixed-window limiter keyed by user id or IP.
- `mapPhaseError()` turns PostgREST codes and our own SQL messages into typed
  `AppError` values. The client never sees raw database text.

### Frontend

- `AppRoutes.tsx` holds every route. Protected pages sit under `ProtectedRoute`
  and `DashboardLayout`.
- `ProtectedRoute` has an optional `requireVerified` mode.
- `services/api.ts` is the single HTTP client. It adds the token, enforces a
  20 second timeout and throws typed `ApiError`s.
- `context/AuthContext` holds the session, `me` and `profile`.
- `styles/` holds the shared design system: `.card`, `.btn`, `.chip`,
  `.discovery-layout`, `.pagination`, `.skeleton*`, `.empty-state`.

## 4. Authentication model

- Supabase Auth is the only identity provider. Email confirmation is required
  (`mailer_autoconfirm: false`).
- Local role values are in `public.user_roles` (one row per user). Clients have
  `select` only. There is no insert, update or delete policy, so a user cannot
  grant a role. The sign-up trigger and the service role create roles.
- Tokens are never read from the body. Every identity comes from `auth.uid()`
  inside SQL, or from the verified token in Express.

## 5. Existing database structure (Phases 3–5)

| Table | Purpose | Owner phase |
| --- | --- | --- |
| `profiles` | One row per auth user, visibility and discoverability | 3 |
| `user_roles` | One role per user | 3 |
| `interests`, `user_interests` | Profile interests | 3 |
| `community_categories`, `communities`, `community_memberships` | Communities | 4 |
| `event_categories`, `events`, `event_attendees` | Events | 5 |
| `connection_requests` | Connection lifecycle, canonical pair | 5 |

Functions exist for community membership, event RSVP and the connection
lifecycle. All are `security definer`, read `auth.uid()` and revoke execute
from `public` and `anon`.

`public.hidden_pair(uuid, uuid)` exists from Phase 5 and returns `false`. It is
the single compatibility hook for blocking. `backend/src/services/safety.ts`
mirrors it.

## 6. Existing privacy mechanisms

- `profiles.profile_visibility`: `PUBLIC`, `MEMBERS`, `PRIVATE`.
- `profiles.discoverable`: hides a member from discovery.
- Discovery and connection functions already filter on both fields.
- Storage buckets are private. Avatar reads use signed URLs.

## 7. Existing blocking, notifications and audit logging

| Feature | State | Evidence |
| --- | --- | --- |
| Blocking | None. Only the `hidden_pair()` stub. | `0016_connection_functions.sql` lines 12–29 |
| Messaging | None. No conversation or message table. | migration list 0001–0018 |
| Reporting | None. No report table. | migration list 0001–0018 |
| Moderation | Roles `MODERATOR` and `ADMINISTRATOR` exist. No moderation tables or endpoints. | `0001`, `0003` |
| Notifications | None. No table, no service, no email client. Resend is not installed. | `backend/package.json` |
| Audit logging | None. No `audit_events` table. | migration list |
| Account status | None. No `ACTIVE`/`SUSPENDED` field. | `0002_profiles.sql` |

## 8. Identified security weaknesses and gaps

1. **No blocks table.** `hidden_pair()` always returns false, so Phase 5
   connection rules honour no block. Phase 6 must replace the body.
2. **No messaging.** There is no private channel at all.
3. **No report or moderation workflow.** The moderator role has no way to act,
   and no record would be kept if it did.
4. **No account restriction model.** A moderator cannot stop an abusive account
   from messaging or sending connection requests, and an application-level
   status cannot silently disable Supabase Auth.
5. **No audit trail.** Privileged actions would leave no record.
6. **Profiles are updated with a table-level grant.**
   `grant select, update on public.profiles to authenticated` (`0006`, line 17).
   A new sensitive column on `profiles` would therefore be writable by its
   owner. Any account-status field must live in a separate table, or the grant
   must be reduced to column level. Phase 6 uses a separate table.
7. **Rate limiting is in-memory.** It is per process and resets on restart. It
   is suitable for one instance, not for a cluster. Message sending needs its
   own limit.
8. **No message-content sanitising convention yet.** The client renders text.
   Phase 6 must keep rendering as text and never use `dangerouslySetInnerHTML`.
9. **Phase 5 client pages are missing.** `AppRoutes.tsx` has no `/events` or
   `/connections` routes. The backend and services exist. This is a Phase 5
   delivery gap, not a Phase 6 defect, but it means safety actions cannot yet be
   added to event and connection pages. Phase 6 adds them to profiles,
   conversations and the safety pages, and records the gap.
10. **No live database.** Migrations 0001–0018 are not applied. No SQL in this
    project has been executed. Every database claim in Phase 6 is design plus
    static review, not observed behaviour.

## 9. Missing functionality that Phase 6 must deliver

- One-to-one private conversations with message persistence, history
  pagination, read state and unread counts.
- Blocking that is enforced in SQL and in the API, across connection requests,
  conversation creation, message sending and discovery.
- Reporting for users, profiles, messages, communities and events, with
  evidence retention for messages.
- A moderation API and dashboard for `MODERATOR` and `ADMINISTRATOR` roles, with
  assignment, status transitions, internal notes, actions and a full audit
  trail.
- Application-level account restrictions that every protected write checks.

## 10. Proposed database changes

| Migration | Contents |
| --- | --- |
| `0019_messaging_schema.sql` | `conversations`, `conversation_members`, `messages`, indexes, constraints, canonical pair |
| `0020_blocking.sql` | `blocks` table, replacement `hidden_pair()`, `blocked_user_ids()`, `block_user`, `unblock_user`, `list_blocked_users` |
| `0021_account_restrictions_and_audit.sql` | `account_restrictions`, `audit_events`, `is_account_suspended()`, `is_messaging_restricted()`, `write_audit_event()` |
| `0022_messaging_functions.sql` | `start_conversation`, `send_message`, `mark_conversation_read`, `list_conversations`, `get_conversation`, `list_messages`, `delete_own_message` |
| `0023_reporting_schema.sql` | report enums, `reports`, `report_evidence`, `report_status_events`, `moderation_actions`, `moderation_notes` |
| `0024_moderation_functions.sql` | `submit_report`, `my_reports`, assignment, status transitions, actions, notes, statistics, `revoke_account_restriction` |
| `0025_phase6_rls.sql` | RLS policies, column grants and function privileges |
| `0026_connection_guards.sql` | suspension and block trigger on `connection_requests` |

## 11. Implementation dependencies

- Phase 5 connection functions must keep working. `hidden_pair()` keeps its
  signature.
- `user_roles` is the only role source. Phase 6 adds no second role system.
- Storage is not needed: Phase 6 has no attachment feature. Reports keep a
  message reference, not a copy of the conversation.
- Notifications are not built. Phase 6 records notification *intent* in the
  audit and report tables and documents the gap. It does not invent an email
  path that cannot be tested.

## 12. Risks and mitigation

| Risk | Mitigation |
| --- | --- |
| Two simultaneous conversation creates | Canonical pair plus partial unique index; function catches `23505` and returns the existing row |
| Capacity of message history | Keyset pagination on `(created_at, id)` with a `limit` |
| Moderator sees unrelated conversations | Report detail returns only the reported message, not the conversation |
| Reporter identity leak | Reporter id is never returned by moderation or user endpoints; report lists for users hide it |
| Role escalation through moderation | Every moderation route uses `authorizeAtLeast('MODERATOR')`; SQL functions re-check the role |
| Suspended user bypasses app checks | `account_is_restricted()` is called by `send_message`, `start_conversation`, `send_connection_request`; Express checks it on the safety and moderation writes |
| Audit tampering | No insert, update or delete policy. Only `security definer` functions write |

## 13. Phase 5 stability decision

Phase 5 has no critical backend defect found by static review: routes are
mounted, type-check passes, tests pass, and SQL is consistent with Phase 3–4
conventions.

Known Phase 5 gaps: the client pages for events and connections are missing,
and no migration has been applied to a live database. These block end-to-end
verification, not the database design.

Decision: **proceed with Phase 6 implementation, with the gaps recorded.** No
Phase 6 acceptance criterion involving the live database or a browser can be
marked passed until migrations are applied and a browser is available.
