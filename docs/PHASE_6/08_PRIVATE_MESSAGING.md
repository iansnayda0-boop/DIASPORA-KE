# Phase 6 — Private messaging

## 1. Model and eligibility

Messaging is one-to-one. A conversation is a canonical user pair
(`pair_low < pair_high`); its unique index prevents duplicate conversations.
Only authenticated, email-verified members can start a new conversation with
an active verified member. Verification is checked in SQL, not trusted from a
client-supplied role or profile field. A member can continue to read an existing
conversation if the recipient later loses verified status.

New conversations also respect blocks, active account/messaging restrictions,
profile visibility, and the recipient's `who_can_message` setting. Privacy
choices are `ALL_ELIGIBLE`, `VERIFIED_ONLY`, `CONNECTIONS_ONLY`, and `NOBODY`.
The default is `ALL_ELIGIBLE`.

## 2. Sending, editing, and replies

`POST /api/conversations/:id/messages { content, replyToMessageId? }`

The database derives the sender from `auth.uid()` and rechecks membership,
conversation state, email verification, blocks, restrictions, and recipient
privacy. It enforces a 4,000-character limit and verifies that a reply target
belongs to the same conversation. Messages are persisted before the API reports
success. Send requests are rate limited to 30 per minute per member.

Members may edit their own active text messages and soft-delete their own
messages. Image and file messages cannot be edited; removing one hides its
attachment from future signed-URL requests. Replies preserve their target even
when the target message is later removed.

## 3. History, read state, and unread counts

`GET /api/conversations/:id/messages?before=…&beforeId=…&limit=30` uses keyset
pagination on `(created_at desc, id desc)`. The UI loads earlier messages
without moving the scroll position.

Opening a conversation marks its current incoming messages read and updates the
member's `last_read_at`. Incoming messages received while it is open are marked
read individually. `GET /api/conversations/unread-count` calculates the total
from stored messages and member cursors; browser counters are not trusted.
Per-message receipts are stored only when the reader has enabled them. The
sender can see a receipt only when that preference permits it.

## 4. Attachments

Attachments use the private `message-attachments` Storage bucket. Uploads are
restricted to conversation members who can send, the recipient's attachment
preference, a 10 MB limit, an allowlist of image/PDF/text/Word MIME types, and
conversation-scoped paths. The API verifies that the uploaded object belongs to
the sender before recording message metadata. Direct table writes are not
granted. Downloads use short-lived signed URLs after a conversation-membership
check; attachment paths are not public URLs.

## 5. Presence and private Realtime

Messages and read receipts are published to `supabase_realtime`. The client
uses authenticated private topics (`messaging:<conversation UUID>`) for
message changes, typing, and presence. Inbox updates use
`messaging-inbox:<authenticated user UUID>`; row-level security on `messages`
still limits each subscription to the caller's conversations.

Policies on `realtime.messages` authorize only active conversation members,
deny blocked pairs, permit typing only when sending is allowed, and respect the
member's online-status preference before accepting presence updates. Database
RLS independently protects message and receipt changes.

In the Supabase Dashboard, disable **Realtime → Settings → Allow public
access** before relying on private-topic authorization. This setting is
project-wide; SQL migrations cannot change it. Verify the setting and Realtime
connection in the target environment.

Presence heartbeat updates are stored only when the member allows online or
last-seen visibility. Discovery and conversation headers suppress online and
last-seen data according to each member's privacy settings.

## 6. Notifications

Message notifications never include private message content. Recipients who
disable `allow_message_notifications` are excluded from message notification
triggers. Notification failures are logged separately and do not change the
message write result.

## 7. Client routes

- `/messages` — paginated inbox, search, unread counts, previews, and verified
  member discovery entry.
- `/messages/discover` — server-filtered verified-member directory with paging.
- `/messages/:id` — live conversation, replies, edits, soft deletion, read
  indicators, attachments, typing/presence, and block/report actions.
- `/settings/messaging` — recipient, presence, read-receipt, attachment, and
  notification preferences.
- `/people/:id` — starts or opens a conversation using the server eligibility
  checks.

Message text and attachment names are rendered as text, not HTML.

## 8. Migration and rollback notes

Migrations `0034_messaging_enhancements.sql` and
`0035_messaging_enhancements_functions.sql` add the enhancement tables, storage
bucket/policies, Realtime publication/policies, and secured RPC functions.
Review the live migration history and run database security advisors after
deployment. These additive changes do not have an automatic down migration:
revert application code if needed, but preserve tables and message data until a
separate data-retention decision is made.
