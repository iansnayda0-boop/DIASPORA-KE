# Phase 7 — Notification and integration architecture

## 1. Overview

Diaspora KE now has one central notification path. Business modules never
insert notification rows directly. They call a trigger after a successful
database write. The trigger builds safe text through a template service and
delegates to the dispatcher, which applies preferences, deduplication, the
in-app row and the email outbox row.

```text
business module (connections, communities, events, messaging, moderation, admin)
        │  successful write (SQL RPC or update)
        ▼
notificationTriggers.service.ts   (reads trusted ids/names, catches all errors)
        │
        ▼
notificationDispatcher.service.ts  notify()
        ├── notificationPreference.service.ts   channel + category decision
        ├── notificationTemplate.service.ts     title / body / safe link
        ├── notifications table                 in-app row (dedupe key)
        └── notification_email_outbox table     one email row (service role)
                 │  non-blocking setImmediate dispatch
                 ▼
        dispatchPendingEmails() ──► email.service ──► resend.provider
                 │                                    │
                 ├── PENDING → PROCESSING → SENT      └── Retry / FAILED
                 └── attempts, backoff, last_error (safe code only)
```

## 2. Backend structure

```text
backend/src/modules/notifications/
├── controllers/
│   ├── notification.controller.ts
│   └── notificationPreferences.controller.ts
├── services/
│   ├── notification.service.ts             user-facing reads and actions
│   ├── notificationDispatcher.service.ts   notify() + dispatchPendingEmails()
│   ├── notificationPreference.service.ts   preference read/write + channel check
│   ├── notificationTemplate.service.ts     all wording and safe links
│   └── notificationTriggers.service.ts     module hooks
├── notification.repository.ts              all SQL access for notifications
├── notification.validation.ts              Zod schemas
├── notification.types.ts                   constants and shapes
├── notification.routes.ts                  /api/notifications + /api/notification-preferences
└── notification.module.ts                  small re-export barrel

backend/src/modules/email/
├── services/
│   ├── email.service.ts                    sendNotificationEmail()
│   └── resend.provider.ts                  fetch-based Resend REST call
├── templates/
│   ├── base.template.ts                    escaping, safe URL join, HTML + text
│   └── notification.template.ts            branded notification email
└── types/email.types.ts

backend/src/scripts/dispatchEmails.ts       outbox runner and queue inspection
```

The structure follows existing module conventions: no framework, no new
dependency, Zod validation, `asyncHandler`, shared `success()` envelope and
`AppError`.

## 3. Access model

- **User-scoped client** (`createUserClient(viewer.accessToken)`) is used for
  every notification read, read update, soft delete and own preference read or
  write. Row-Level Security also applies there, so ownership is enforced twice
  (service query filter + policy).
- **Service-role client** (`getAdminClient()`) is used only on the server for:
  - inserting notification and outbox rows for another user,
  - reading another user's preference row,
  - reading the member/organiser/attendee/peer ids used as recipients,
  - reading the recipient email from Supabase Auth at send time.
- No endpoint accepts a user id from the request body or query. Recipients come
  only from authenticated identity or trusted database rows.
- The Resend key and service-role key are read from backend environment
  variables only. The frontend has no notification secrets.

## 4. Categories and types

Categories: `CONNECTIONS`, `COMMUNITIES`, `EVENTS`, `MESSAGING`, `MODERATION`,
`ACCOUNT`, `SYSTEM`. Types are fixed constants in
`notification.types.ts`; the full mapping is in
`PHASE_7_NOTIFICATION_CATALOGUE.md`.

## 5. Preference policy

- `in_app_enabled`, `email_enabled` control channels.
- `connections`, `communities`, `events`, `messages`, `moderation`, `system`
  control optional categories.
- `ACCOUNT` has no preference key and is always delivered in-app and by email.
  Account-security messages cannot be silently turned off.
- Missing preference rows use defaults (all on).

## 6. Deduplication

- `notifications` has a unique index on `(user_id, dedupe_key)`. A duplicate
  insert returns no row, and the dispatcher stops before queuing email.
- `notification_email_outbox` has a unique `notification_id` and a unique
  `(dedupe_key)` that includes the recipient id (`email:<recipient>:<key>`).
- Each trigger supplies a key tied to the business event, for example
  `connection_request:<requestId>`, `community_review:<membershipId>:<decision>`,
  `event_rsvp_confirmed:<eventId>:<userId>:<rsvpAt>`,
  `message:<conversationId>:<minute>`, `moderation_action:<actionId>`.
- Message notifications use a one-minute bucket per conversation, which stops
  rapid message sequences from producing one email per message.
- Event update dedupe uses a short hash of the material event state, so a
  repeated identical PATCH is a no-op for notifications and a real change still
  notifies.

## 7. Email delivery reliability

- Business operation commits first. The outbox row is created afterwards. A
  notification or Resend failure never fails or rolls back the operation.
- Delivery is **transactional outbox**, not direct send: the row is claimed with
  a conditional update `status = PENDING → PROCESSING`; a second worker cannot
  claim it.
- Transient failures (network, timeout, HTTP 408/429/5xx) are retried with
  exponential backoff: 1 min, 2 min, ... capped at 60 min, `max_attempts = 3`.
- Permanent failures (other 4xx, missing recipient email, not-configured email)
  are marked `FAILED` with a short safe error code.
- Rows stuck in `PROCESSING` for over 10 minutes are recovered on the next
  dispatch pass (retried or failed by attempt count).
- `SENT` means Resend accepted the message and returned a message id. Provider
  webhook confirmation of final delivery is not implemented, so the system does
  not claim more than provider acceptance.
- If email is not configured, outbox rows stay `PENDING`. As soon as
  `RESEND_API_KEY` and `EMAIL_FROM` are set, the next pass delivers them.
- Recovery: `npm run emails:dispatch -w backend` (one pass),
  `-- --loop` (every 60 s), `-- --stats` (queue counts).

## 8. Email content safety

- One responsive branded template (`base.template.ts`) with heading, body, call
  to action and footer preference link.
- Every user-controlled value is HTML-escaped before it enters the HTML.
- Links are app-relative paths validated by `safeLinkPath`; only `http(s)` base
  URLs are joined.
- Private message text is never stored in a notification or email. The
  notification says only that the user has a new message.
- Moderation emails never include `internal_note`, moderator notes or reporter
  identity.

## 9. Frontend structure

```text
frontend/src/features/notifications/
├── components/
│   ├── NotificationBell.tsx
│   ├── NotificationDropdown.tsx
│   ├── NotificationCard.tsx
│   ├── NotificationList.tsx
│   ├── NotificationFilters.tsx
│   ├── NotificationEmptyState.tsx
│   ├── NotificationBadge.tsx
│   └── NotificationSkeleton.tsx
├── pages/
│   ├── NotificationsPage.tsx
│   └── NotificationSettingsPage.tsx
├── services/notificationService.ts
├── hooks/
│   ├── useNotifications.ts
│   └── useUnreadNotifications.ts
├── types/notification.types.ts
├── notificationUtils.ts
├── notificationUtils.test.ts
└── styles/notifications.css
```

- The bell sits in the signed-in header (`DashboardLayout`), shows the unread
  badge and opens a dropdown with the eight most recent notifications.
- Unread count refreshes every 60 seconds and immediately after any action
  through a lightweight `window` event (`diaspora:notifications-changed`). No
  Supabase Realtime is used.
- Routes: `/notifications` and `/settings/notifications` (verified members).
- All mutations go through the API. The frontend never creates a notification.
- Links rendered by `NotificationCard` are checked with `isSafeAppPath`.

## 10. Known design limits

- No background worker service exists. Dispatch runs after the triggering
  request (non-blocking) plus the manual script. On a single backend process
  that is enough for this project; a multi-instance deployment should run the
  script with `--loop` or a scheduler.
- Frontend connection-request and event-detail pages do not exist yet (Phases
  5–6 deferred them), so those links point to existing pages: `/people/:id` for
  connection actions, `/communities/:id` or `/dashboard` for events.
- Event creation notifies only members of the linked community. Standalone
  public events have no audience list and send no notification.
- Revoking an account restriction does not create a notification (the existing
  SQL function returns no target user). Documented as outstanding.
