# Diaspora KE — Messaging Repair Report

Date: 31 December 2026
Project: `kzssijwxakagqervpids.supabase.co`

## 1. Root cause of each reported error

### Error 1 — "Sending is unavailable because of the current conversation permissions…"

The UI said "block or recipient settings" for every `canSend = false` result. The
backend returned only a boolean and the frontend guessed the reason.

Two separate issues existed:

1. **Genuine block in the affected conversation.** Live data shows one row in
   `public.blocks`: user `826837c0-…` blocked user `a74a2d36-…` on 29 December
   2026. The conversation `c0fae091-…` belongs to that pair. `hidden_pair()`
   therefore returns true and `conversation_can_send()` correctly returns false.
   Messages are supposed to be blocked in both directions for that pair. The
   error was misleading, not the block itself.
2. **Recipient privacy settings were silently disabled.** Migration 0045 added
   triggers that forced `messaging_privacy_settings.who_can_message` to
   `ALL_ELIGIBLE` and `profiles.allow_direct_messages` to true on every write.
   The backend `updateMessagingPrivacy()` also hardcoded `ALL_ELIGIBLE`. The
   settings page offered the choice but every save was overwritten.

### Error 2 — "Live updates are unavailable. This conversation checks for new messages every few seconds."

`ConversationPanel` and `MessagingContext` set `realtimeUnavailable = true` on
`CHANNEL_ERROR`, `TIMED_OUT` or `CLOSED`, and never retried the channel. The
conversation effect also depended on the privacy-settings state, so the channel
was removed and recreated when privacy finished loading. A stale channel
callback from the previous conversation could also flip the flag for the next
conversation.

The client now retries realtime with backoff (5 s up to 30 s), ignores stale
channel callbacks, does not resubscribe when privacy settings load, and keeps
controlled polling active while the channel is down. Realtime table publication
is ensured by the new migration. Private-channel RLS policies from migrations
0034, 0040 and 0048 are unchanged.

### Error 3 — "Message reactions could not be loaded."

Live schema check shows `public.message_reactions` has the old 0040 column
`reaction` and **no `emoji` column**. Migration 0049 was never applied. It
declares the same table with `CREATE TABLE IF NOT EXISTS`, which did nothing on
the existing table, so the backend query `select id, message_id, user_id, emoji,
created_at` fails with `42703 column message_reactions.emoji does not exist`.
The toggle, favourite and archive RPCs from 0049 are also missing (PostgREST
`PGRST202`).

The reaction error is already isolated from message loading; the conversation
now also loads even when the message request fails, with separate **Retry
messages** and **Retry reactions** actions.

### Why only some conversations were affected

- Sending: conversation `c0fae091-…` is the pair with the real block. All five
  live accounts are email-confirmed, no account restrictions exist, and all
  privacy rows are `ALL_ELIGIBLE`. That is the only conversation whose send
  permission is legitimately false.
- Reactions and reaction realtime affect every conversation on the live project
  until 0049 and 0052 are applied.
- Realtime warnings depend on when the channel failed or was recreated, not on
  the conversation content.

## 2. Live database inspection (read-only REST probes)

Checked on the live project with the server key:

| Object | Live result |
| --- | --- |
| `messages` | exists; 10 rows; `client_message_id` missing (expected before 0053) |
| `conversation_members` | exists; **`is_favourite` missing** (0049 not applied) |
| `message_reactions` | exists; **`reaction` column only, `emoji` missing** |
| `message_reads` | exists; 6 rows |
| `message_attachments` | exists; 0 rows |
| `conversations` | exists; 5 rows, all `ACTIVE` |
| `blocks` | exists; 1 row (the blocked pair above) |
| `messaging_privacy_settings` | exists; all rows `ALL_ELIGIBLE` |
| `profiles` | exists; `allow_direct_messages = true` for all rows |
| `account_restrictions` | exists; 0 rows |
| `connection_requests` | exists |
| `auth.users` | 5 accounts, all email-confirmed, none banned |
| RPC `get_conversation`, `send_message`, `list_messages`, `start_conversation`, `mark_conversation_read`, `mark_message_read`, `edit_message`, `delete_own_message`, `get_message_reads` | exist (`AUTH_REQUIRED` when called without a user token) |
| RPC `toggle_message_reaction`, `set_conversation_favourite`, `set_conversation_archived` | **missing (`PGRST202`)** |
| Publication membership, RLS catalog definitions, function bodies | cannot be read through PostgREST; verify with the SQL below |

## 3. Migrations to apply (in order)

No SQL execution path (database connection, Supabase CLI or Management API
token) exists in this workspace, so these migrations are **not applied** on the
live project.

1. `database/migrations/0049_messaging_interface_upgrade.sql`
   — adds `is_favourite`, `message_reactions` for fresh databases, reaction and
   favourite/archive RPCs, and `list_conversations`/`get_conversation` v3.
2. `database/migrations/0052_messaging_reactions_schema_repair.sql`
   — adds/backfills `emoji` on the existing 0040 table, removes only duplicate
   visible reactions, installs the unique key and participant read policy,
   creates the emoji-aware reaction RPCs, adds `message_reactions` to realtime.
3. `database/migrations/0053_messaging_delivery_permissions_realtime_repair.sql` (new)
   — removes the 0045 forced privacy triggers, restores recipient privacy
   choices in send/start checks, adds `conversation_send_block_reason()` and
   updates `conversation_can_send()`, adds `messages.client_message_id` and
   idempotent `send_message` / `send_message_attachment`, returns
   `send_blocked_reason` from `list_conversations` / `get_conversation`, ensures
   the realtime publication has `messages`, `message_reads` and
   `message_reactions`, and reloads the PostgREST schema cache.

Status migrations `0050` and `0051` remain separate and are still unapplied.

Run each file in Supabase → SQL Editor for project `kzssijwxakagqervpids`, in
the order above. Do not rerun `0040`–`0048`.

## 4. Code changes

### Backend

- `messaging.types.ts`: `send_blocked_reason` in conversation rows and
  `sendBlockedReason` in summaries.
- `messaging.repository.ts`: optional `p_client_message_id` for text and
  attachment sends.
- `messaging.validation.ts`: optional `clientMessageId` UUID.
- `messaging.controller.ts`, `messaging.service.ts`: pass the idempotency key,
  map `sendBlockedReason`.
- `utils/supabaseErrors.ts`: `RECIPIENT_PRIVACY`, `DUPLICATE_CLIENT_MESSAGE_ID`,
  neutral `BLOCKED` message.

### Frontend

- `features/messaging/types.ts`: `sendBlockedReason`, full reaction emoji list
  (adds 😠).
- `features/messaging/services/messagingService.ts`: sends `clientMessageId` for
  text and attachment messages.
- `features/messaging/components/ConversationPanel.tsx`:
  - loads conversation and messages separately; message failure keeps the chat
    header and shows **Retry messages**;
  - accurate send-unavailable messages per backend reason (block, privacy,
    account restriction, email verification, unavailable recipient, inactive);
  - reaction failure remains an isolated alert with **Retry reactions**;
  - realtime reconnect with backoff, stale-channel guard, no resubscribe when
    privacy loads;
  - retry-safe send key: retrying the same draft reuses the same
    `clientMessageId`, so a send that committed before a timeout is not
    duplicated.
- `features/messaging/context/MessagingContext.tsx`: realtime reconnect with
  backoff and stale-channel guard for the inbox.

## 5. Security and data safety

- No RLS policy was disabled or weakened.
- Blocking remains enforced in both directions by `hidden_pair()`.
- Recipient privacy checks are enforced in the database functions.
- Backend remains the final authority; the frontend only displays the reason the
  backend returns.
- Existing messages, conversations, blocks and settings are preserved.
- Only duplicate reaction rows that map to the same user/message/emoji
  (`LIKE` and `THUMBS_UP` both become 👍) are removed by 0052.
- Sends stay inside participant-checked `SECURITY DEFINER` RPCs.

## 6. Checks run

- `npm run typecheck -w backend`: pass.
- `npm run typecheck -w frontend`: pass.
- `npm test -w backend -- tests/messagingReactions.test.ts tests/phase6Routes.test.ts tests/phase6Validation.test.ts`:
  57 tests passed in 3 files.
- Live REST probes listed in section 2.

## 7. Not verified / manual steps

- Migrations 0049, 0052 and 0053 have not been run on the live project.
- Live two-account tests A–H (send, multiple conversations, block/unblock,
  privacy, reactions, realtime and recovery, unauthorized access, refresh) were
  not run because the database functions are not deployed and no browser is
  available in this environment.
- Realtime publication and `realtime.messages` RLS could not be read through
  REST. Verify with the queries below.
- Desktop and mobile layouts were not visually reviewed.

### Verification queries after applying the migrations

```sql
-- Reaction schema and emoji allow-list
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'message_reactions'
order by ordinal_position;

-- Messaging RPCs exist and authenticated can execute them
select p.oid::regprocedure as signature,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in (
    'toggle_message_reaction', 'react_to_message',
    'set_conversation_favourite', 'set_conversation_archived',
    'conversation_send_block_reason', 'conversation_can_send',
    'send_message', 'send_message_attachment',
    'list_conversations', 'get_conversation'
  );

-- Realtime tables
select tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
  and tablename in ('messages', 'message_reads', 'message_reactions');

-- Realtime authorization policies
select tablename, policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'realtime' and tablename = 'messages';

-- Forced privacy triggers must be gone
select tgname from pg_trigger
where tgrelid in ('public.profiles'::regclass, 'public.messaging_privacy_settings'::regclass)
  and not tgisinternal
  and tgname like 'force_all_members_private_messages%';

-- The reported blocked conversation (read-only)
select c.id, c.status, cm.user_id,
       public.conversation_can_send(c.id, cm.user_id) as can_send,
       public.conversation_send_block_reason(c.id, cm.user_id) as reason
from public.conversations c
join public.conversation_members cm on cm.conversation_id = c.id
where c.id = 'c0fae091-c075-47fb-87db-e545bcbd4ba7'::uuid;
```

Expected: one `emoji` column, all listed RPCs executable by `authenticated` and
not by `anon`, three realtime tables, no forced privacy trigger, and the blocked
conversation returns `can_send = false, reason = 'BLOCKED'` for both members.
