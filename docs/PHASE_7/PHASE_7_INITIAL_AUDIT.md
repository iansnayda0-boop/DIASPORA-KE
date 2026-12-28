# Phase 7 — Initial audit (Stage 7.1)

Date: 28 December 2026
Scope: full repository inspection before any Phase 7 code was written.

## 1. Existing notification functionality

- There is **no** notification system: no table, no backend module, no frontend
  bell or notification page, no notification API route.
- `backend/src/routes/index.ts` ends with a comment that lists `notifications`
  as future work.
- `docs/PHASE_6/06_NOTIFICATIONS_AND_EMAIL.md` records the Phase 6 decision:
  Phase 6 stores events and privacy rules, but sends no notifications.
- Unread indicators exist only for private messages. They come from
  `list_conversations()` in SQL, not from a notification table.
- The frontend shows action results with `Alert` messages only.

## 2. Existing email functionality

- Supabase Auth sends its own account emails (verification, password reset).
- `backend/src/config/env.ts` reads `RESEND_API_KEY` into `config.resendApiKey`
  but nothing uses it.
- `backend/.env.example` lists `RESEND_API_KEY=` and says "Needed from Phase 7".
  `EMAIL_FROM` and `APP_BASE_URL` are not defined yet.
- There is no email service, no HTML template and no Resend dependency.

## 3. Existing notification-related database structures

Migration history inspected: `0001`–`0029`.

| Entity | Exists? | Definition found |
| --- | --- | --- |
| `notifications` | No | — |
| `notification_preferences` | No | — |
| `email_outbox` | No | — |
| `profiles` | Yes | `0002_profiles.sql`: `user_id` unique, `full_name`, `username`, `profile_visibility`, `discoverable` |
| `audit_events` | Yes | `0021_account_restrictions_and_audit.sql`: actor, action, target, metadata; moderators-only read |
| `connection_requests` | Yes | `0015_connection_schema.sql`: `sender_id`, `recipient_id`, status, one active row per pair |
| `community_memberships` | Yes | `0008_community_schema.sql`: unique `(community_id, user_id)`, status and role enums |
| `events` | Yes | `0013_event_schema.sql`: organizer, community, visibility, status, times |
| `event_attendees` | Yes | `0013_event_schema.sql`: unique `(event_id, user_id)`, `GOING` / `CANCELLED` |
| `messages` | Yes | `0019_messaging_schema.sql`: sender must be a conversation member; soft delete |
| `reports` | Yes | `0023_reporting_schema.sql`: reporter, reported user, status, resolved time |
| `moderation_actions` | Yes | `0023`: `target_user_id`, `reason`, `internal_note` (column is not granted to clients) |
| `account_restrictions` | Yes | `0021`: `kind = ACCOUNT / MESSAGING`, expiry, revoke time |

Write path conventions: Phase 4–6 tables use RLS, column-level grants and
`security definer` SQL functions for writes. `backend/src/config/supabase.ts`
provides a user-scoped client (RLS applies) and a service-role client
(server only, bypasses RLS).

## 4. Existing module integration points

| Module | Operation | Returned data that can drive a notification |
| --- | --- | --- |
| connections | `send_connection_request` | row with `sender_id`, `recipient_id`, `id` |
| connections | `accept_connection_request` | row with `sender_id` (original requester), `recipient_id` |
| communities | `join_community` | membership row with `status`, `user_id`, `community_id` |
| communities | `review_membership` | membership row with `user_id`, `status` |
| communities | `remove_community_member` | membership row with `user_id`, `status = REMOVED` |
| communities | `update_community` | updated community row |
| communities | `transfer_community_ownership` | void, caller passes `newOwnerUserId` |
| events | `create_event` / `cancel_event` | event row |
| events | `update_event` | updated event row |
| events | `rsvp_event` / `cancel_rsvp` | attendee row with `rsvp_at` |
| messaging | `send_message` | message row with `conversation_id`, `sender_id`; DB rejects blocked pairs |
| moderation | `moderation_set_status` | void; report can be read again |
| moderation | `moderation_add_action` | action row with `id`, `target_user_id`, `action_type`, `reason`; `internal_note` must stay hidden |
| admin | `role_management_set_account_status` | status change for a target user |

## 5. Missing functionality

1. Notification tables, preferences, email outbox, indexes and RLS policies.
2. Central notification service with preference checks, deduplication and
   delivery tracking.
3. Notification API endpoints (list, unread count, read, read-all, delete,
   preferences).
4. Email service with Resend, templates, retry and duplicate prevention.
5. Automatic triggers in connections, communities, events, messaging,
   moderation and account administration.
6. Frontend bell, dropdown, notifications page and preferences page.
7. Automated tests and Phase 7 documentation.

## 6. Security weaknesses found

1. No notification ownership model exists. A new table needs strict RLS so a
   user reads and updates only their own rows.
2. Creating notifications for another user requires the service-role key. That
   key must stay server-side, and all recipient ids must come from database
   rows, never from a request body.
3. `moderation_actions.internal_note` and `moderation_notes` are private. Any
   notification text must exclude them, and must exclude reporter identity.
4. Private message content must not go into email or previews. Conversation
   members must be checked before notifying.
5. Report/restriction data must not leak the moderator or reporter.
6. `RESEND_API_KEY` is server-only today; the new email module must not import
   it into frontend code and must not log it.
7. `authenticate()` blocks suspended accounts from all routes except
   `/auth/me`, `/auth/status`, `/profiles/me`. Suspended accounts therefore
   cannot open `/api/notifications`; account notification email is the usable
   channel for them. This is acceptable and documented.

## 7. Existing defects found

1. Frontend connection pages and event pages are not implemented (noted in
   Phase 5 and Phase 6 logs). Notification links must not point to routes that
   do not exist, so connection notifications link to `/people/:id` (the public
   profile) and event notifications link to `/communities/:id` for community
   events or `/dashboard` for standalone events until those pages exist.
2. There is no background job runner. Email delivery must be non-blocking,
   retryable and recoverable through a script rather than a queue service.
3. Migrations `0001`–`0029` are marked applied in `DEVELOPMENT_PROGRESS.md`;
   migration `0030` created in this phase has **not** been applied.

## 8. Recommended implementation changes

1. Add `0030_phase7_notifications.sql` with `notifications`,
   `notification_preferences`, `notification_email_outbox`, enums, indexes,
   RLS policies and column grants.
2. Add `backend/src/modules/notifications/*` and
   `backend/src/modules/email/*`.
3. Use the service-role client only inside the notification/email backend to
   insert rows and read other users' preferences. Use the user-scoped client
   for all notification reads and read/delete updates so RLS also protects
   them.
4. Wrap every trigger in a safe helper. A notification or email failure must
   never fail or roll back a successful business operation.
5. Use a deduplication key per recipient. Insertions that hit the unique index
   are treated as duplicates and create no second notification or email.
6. Use an outbox row per notification. Dispatch after commit, claim rows with a
   conditional update, retry transient failures with backoff, cap attempts.
7. Escape all user-controlled text in HTML email.

## 9. Files to modify

- `backend/src/config/env.ts` (add `EMAIL_FROM`, `APP_BASE_URL`)
- `backend/.env.example`
- `backend/src/routes/index.ts` (mount notification routes)
- `backend/src/modules/connections/connection.service.ts`
- `backend/src/modules/communities/community.service.ts`
- `backend/src/modules/events/event.service.ts`
- `backend/src/modules/messaging/messaging.service.ts`
- `backend/src/modules/moderation/moderation.service.ts` and repository
- `backend/src/modules/admin/admin.service.ts`
- `frontend/src/routes/AppRoutes.tsx`
- `frontend/src/layouts/DashboardLayout.tsx`
- `frontend/src/features/profiles/pages/Settings.tsx`
- `frontend/src/styles/*` (new `notifications.css`)

## 10. Database migration requirements

New migration `database/migrations/0030_phase7_notifications.sql` (not applied
yet):

- `notifications` with `user_id`, `category`, `type`, `title`, `body`,
  `link_path`, `read_at`, `deleted_at`, `related_entity_type`,
  `related_entity_id`, `dedupe_key`, `created_at`; unique `(user_id,
  dedupe_key)`; indexes on recipient + time and unread rows; RLS: read own,
  update own `read_at` / `deleted_at`; no client insert or hard delete grant.
- `notification_preferences` with one row per user; RLS and grants for own
  select, insert and update only.
- `notification_email_outbox` with status, attempts, backoff time, provider
  message id and safe last error; RLS enabled, no client grants (service role
  only).
- Enum types `notification_category` and `email_delivery_status`.
