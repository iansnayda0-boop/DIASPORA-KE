# Phase 6 — Private messaging

## 1. Model

One-to-one conversations only. A conversation is a canonical pair
(`pair_low < pair_high`). The unique index on the pair is the hard rule against
duplicates; `start_conversation()` also checks first and returns the existing
conversation.

```
conversations 1 ── * conversation_members
conversations 1 ── * messages
```

## 2. Starting a conversation

`POST /api/conversations { recipientId }`

Checks, in order:

1. The caller is signed in and email-verified.
2. Account is not suspended.
3. The recipient exists and is not the caller.
4. The recipient is not suspended.
5. A `PRIVATE` profile requires an accepted connection.
6. No block in either direction.
7. Return the existing conversation, or create the row and both member rows.

Two simultaneous requests: one insert wins; the loser catches the unique
violation and returns the winner's row, so the user never sees an error.

## 3. Sending a message

`POST /api/conversations/:id/messages { content }`

The SQL function derives the sender from `auth.uid()`. It checks membership, the
conversation status, a block in either direction, suspension, a messaging
restriction, and the length (1–4000 characters after trim). It inserts the
message and moves `conversations.last_message_at` in the same call.

Express adds a rate limit of 30 messages per minute per member, plus a body
limit. The message is only shown as sent after the API returns the stored row.

## 4. Reading history

`GET /api/conversations/:id/messages?before=…&beforeId=…&limit=30`

Keyset pagination on `(created_at desc, id desc)`. The service asks for
`limit + 1` rows to set `hasMore`, then returns the extra row only as a cursor.
The client shows "Load older messages" when `hasMore` is true.

Deleted messages return `content: null`, `isDeleted: true`. The row stays.

## 5. Read state and unread counts

`PATCH /api/conversations/:id/read` updates only the caller's
`conversation_members.last_read_at`. Unread count is calculated by SQL:

```
messages in the conversation
where sender_id <> caller
  and deleted_at is null
  and (last_read_at is null or created_at > last_read_at)
```

No client counter is trusted.

## 6. Deletion policy

A sender can soft-delete their own message (`DELETE
/api/conversations/:id/messages/:messageId`). The text stays in the row for
evidence. The conversation shows "This message was removed." A sender cannot
delete another member's message. There is no editing.

## 7. Realtime

Supabase Realtime is not configured for these tables. The implementation uses
an explicit refresh: the conversation page loads on open, updates after send and
marks read on open, and the inbox reloads when opened. There is **no** realtime
subscription, and this document does not claim one. A polling or Realtime
upgrade is a Phase 7 item.

## 8. Client

- `/messages` — inbox with search, unread badge, last-message preview, empty state.
- `/messages/:id` — participant header, block and report actions, message
  bubbles (mine vs theirs), timestamps, remove and report per message, composer
  with character count and disabled state.
- Profile page — "Send a message" starts or opens the conversation, plus Block
  and Report actions.

All message text is rendered as text, so HTML in a message is shown literally.
