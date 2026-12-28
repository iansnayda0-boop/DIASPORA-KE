# Phase 7 — Integration report

How each existing module now connects to the notification system. Every hook
runs **after** the business write succeeds and is wrapped in `safeTrigger` or
`notify`, so a notification failure is logged and never changes the business
result.

## 1. Authentication

- Notification and preference routes use the existing `authenticate()`
  middleware. Identity comes from the verified Supabase token.
- Logging out removes the token, so protected notification calls return 401.
- A new user sees only their own rows (RLS + service filter).
- Suspended accounts are blocked by existing middleware; account-status email
  is the usable channel.

## 2. User profiles

- Notification text uses `full_name` or `username` only, with the same fallback
  label "Diaspora member" used elsewhere.
- No email address, location, bio or other private profile field is copied
  into a notification.
- Names read for notifications use the service-role client only to resolve the
  display name from the server-side profile row; no profile data is returned to
  the caller.

## 3. People discovery / connections

- `connection.service.ts`:
  - `sendRequest` → `triggerConnectionRequested` → recipient notification +
    email, link `/people/:senderId`.
  - `acceptRequest` → `triggerConnectionAccepted` → original sender, link
    `/people/:recipientId`.
- Only a successful RPC triggers. Duplicate requests fail in SQL before the
  trigger.
- Reject/cancel/remove do not notify.

## 4. Communities and memberships

- `community.service.ts`:
  - `joinCommunity` (pending) → organisers (approved OWNER/ORGANISER, requester
    excluded).
  - `reviewRequest` → requester with approved or respectful rejected wording.
  - `removeMember` → removed member.
  - `updateCommunity` → approved members except the actor; image-only changes
    do not notify.
  - `transferOwnership` → new owner.
- Recipient lists come from `community_memberships` rows, never from request
  input.
- Notification text includes only the community name; no private description or
  member data.

## 5. Events and RSVP

- `event.service.ts`:
  - `createEvent` → approved members of the linked community except the
    organiser.
  - `updateEvent` → `GOING` attendees except the actor when a material field
    changes (title, times, venue, location, city, country, format, visibility).
  - `cancelEvent` → `GOING` attendees except the actor.
  - `rsvp` → confirmation to the caller only when the RPC returned `GOING`
    (full, closed or cancelled events fail before this point).
  - `cancelRsvp` → cancellation confirmation to the caller.
- The meeting link and joining instructions are never copied into notification
  text.
- Dedupe key for updates uses a hash of the event state; repeated identical
  updates do not duplicate notifications.

## 6. Private messaging

- `messaging.service.ts` `sendMessage` → `triggerMessageReceived` notifies the
  other conversation member(s) found from `conversation_members`.
- Message body is never used. A one-minute per-conversation dedupe key batches
  rapid messages.
- The existing SQL `send_message` guard already rejects blocked pairs and
  non-participants, so no prohibited notification can be generated.
- Unread message badges in the inbox remain database-driven as before.

## 7. Blocking

- No notification code bypasses the existing block checks. Connection and
  message creation still fail in SQL for blocked pairs before triggers run.
- Block and unblock actions do not create notifications, so block status is not
  disclosed.

## 8. Reporting and moderation

- `moderation.service.ts`:
  - `setReportStatus` → reporter notification for `ACTION_TAKEN`, `DISMISSED`
    or `RESOLVED`.
  - `performAction` → notification to the affected member for `WARN_USER`,
    `RESTRICT_MESSAGING`, `SUSPEND_ACCOUNT`, `REMOVE_CONTENT`, and a report
    outcome update to the reporter.
- `internal_note`, moderator notes, evidence content, moderator identity and
  reporter identity are never included.
- Reporter notifications link to `/reports`; restriction/suspension links go to
  `/account/restricted`.

## 9. Account administration

- `admin.service.ts` `setAccountStatus` → `triggerAccountStatusChanged` for the
  target user after the RPC succeeds (suspended vs restored wording).
- `ACCOUNT` category ignores notification preferences and is always delivered
  in-app and by email.

## 10. Navigation links

| Notification | Path | Route exists? | Access |
| --- | --- | --- | --- |
| Connection request / accepted | `/people/:id` | Yes | Signed-in member; public profile rules apply |
| Community request / decision / update / ownership | `/communities/:id` | Yes | Existing community privacy rules apply |
| Community removed | `/communities` | Yes | Signed-in |
| Event (community) | `/communities/:id` | Yes | Member was eligible; community privacy rules apply |
| Event (standalone) | `/dashboard` | Yes | Signed-in |
| New message | `/messages/:conversationId` | Yes | Participant only (existing RLS) |
| Report outcome | `/reports` | Yes | Own reports page |
| Account restriction/suspension | `/account/restricted` | Yes | Signed-in |
| Account restored | `/dashboard` | Yes | Signed-in |

Destinations were chosen from routes that exist in `AppRoutes.tsx` today.
Connection and event-detail pages are still deferred; the catalogue documents
this.

## 11. Existing contracts

No existing API request or success response shape was changed. The only new
outbound work is post-success notification creation, which is isolated by the
safe trigger wrappers. All earlier backend (196) and frontend (39) tests still
pass.
