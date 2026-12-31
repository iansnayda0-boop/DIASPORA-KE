# Diaspora KE Messaging Repair Report (Migration 0057)

Date: 2026-12-31

## 1. Root causes identified

1. The backend calls newer messaging RPC signatures that exist only in migrations 0049/0052/0053/0054:
   - `send_message(p_conversation, p_content, p_reply_to, p_client_message_id)`
   - `send_message_attachment(..., p_client_message_id)`
   - `toggle_message_reaction(p_message, p_emoji)`
   - `set_conversation_favourite`, `set_conversation_archived`
   - `list_conversations` / `get_conversation` shapes with `is_favourite`, `can_attach`, `send_blocked_reason`
   - `conversation_send_block_reason`
   If those migrations are not applied, PostgREST returns `PGRST202`, which the backend maps to `MESSAGING_RPC_UNRESOLVED` ("The messaging API could not resolve a database function...").
2. The live `message_reactions` table came from migration 0040 and has a legacy `reaction` column. Migration 0049's `CREATE TABLE IF NOT EXISTS` did not add `emoji`. Without 0052, the reaction query fails with `42703` / `PGRST204` ("Message reactions could not be loaded").
3. The backend reaction loader used a direct table select on `message_reactions` instead of an authorized RPC, so it depended on both the new column and RLS being applied exactly right.
4. Backend error handling logged only a generic code and returned a generic message, hiding the failing function name and the real PostgREST/PostgreSQL error from server logs.
5. Realtime publication: `message_reactions`, `message_reads` and `messages` must be in `supabase_realtime` for live reactions, receipts and inbox updates.

## 2. Files inspected

Frontend:
- `frontend/src/features/messaging/components/ConversationPanel.tsx`
- `frontend/src/features/messaging/context/MessagingContext.tsx`
- `frontend/src/features/messaging/services/messagingService.ts`
- `frontend/src/features/messaging/types.ts`

Backend:
- `backend/src/modules/messaging/messaging.repository.ts`
- `backend/src/modules/messaging/messaging.service.ts`
- `backend/src/modules/messaging/messaging.controller.ts`
- `backend/src/modules/messaging/messaging.routes.ts`
- `backend/src/modules/messaging/messaging.validation.ts`
- `backend/src/modules/messaging/messaging.types.ts`
- `backend/src/utils/supabaseErrors.ts`
- `backend/tests/messagingReactions.test.ts`
- `backend/tests/phase6Routes.test.ts`, `phase6Validation.test.ts`

Database:
- `database/migrations/0019_messaging_schema.sql`
- `database/migrations/0022_messaging_functions.sql`
- `database/migrations/0025_phase6_rls.sql`
- `database/migrations/0034_messaging_enhancements.sql`
- `database/migrations/0035_messaging_enhancements_functions.sql`
- `database/migrations/0040_advanced_community_and_messaging.sql`
- `database/migrations/0047_fix_conversation_member_read_policy.sql`
- `database/migrations/0048_fix_messaging_presence_authorization.sql`
- `database/migrations/0049_messaging_interface_upgrade.sql`
- `database/migrations/0052_messaging_reactions_schema_repair.sql`
- `database/migrations/0053_messaging_delivery_permissions_realtime_repair.sql`
- `database/migrations/0054_navigation_badges_unread_counts.sql`

## 3. Files modified

- `backend/src/modules/messaging/messaging.repository.ts`
- `backend/tests/messagingReactions.test.ts`
- `frontend/src/features/messaging/components/ConversationPanel.tsx`
- New migration: `database/migrations/0057_messaging_complete_repair.sql`
- New report: `docs/messaging/MESSAGING_REPAIR_REPORT_0057.md`

## 4. New migration file

`database/migrations/0057_messaging_complete_repair.sql`

It consolidates and re-applies the missing 0049, 0052, 0053 and 0054 repairs, plus:
- schema guards for member flags and `messages.client_message_id`;
- `get_message_reactions(p_message_ids uuid[])` RPC with membership checks;
- explicit `add_message_reaction` and `remove_message_reaction` RPCs;
- RLS reassertion and grants for all messaging tables and RPCs;
- realtime publication entries for `messages`, `message_reads`, `message_reactions`, `conversations`, `conversation_members`;
- `replica identity full` for reaction/read DELETE payloads;
- a final verification block that fails clearly if any required function is missing;
- `notify pgrst, 'reload schema'`.

The migration is repeatable and does not drop tables or user data. Legacy `reaction` values are converted to `emoji`; duplicate visible reactions are removed only where they violate the new uniqueness rule.

## 5. Existing database objects repaired

- `message_reactions`: added/backfilled `emoji`, enforced NOT NULL, allowed emoji list, uniqueness on `(message_id, user_id, emoji)`, RLS select policy, grants, realtime publication and replica identity.
- `conversation_members`: `is_archived`, `is_favourite`, `is_muted`, `is_pinned`, `is_group_admin`, `last_read_at`.
- `messages`: `client_message_id`, `deleted_at`, `deleted_by`, `edited_at`, `reply_to_message_id`, index on conversation + created time.
- `message_reads`, `message_attachments`, `messaging_privacy_settings`: RLS policies and grants reasserted.
- Realtime publication for messaging tables restored.

## 6. RPC functions created or corrected

Verified/restored:
`list_conversations(integer, integer)`, `get_conversation(uuid)`, `start_conversation(uuid)`,
`send_message(uuid, text, uuid, uuid)`, `send_message_attachment(uuid, text, text, text, bigint, text, uuid, uuid)`,
`list_messages(uuid, timestamptz, uuid, integer)`, `mark_conversation_read(uuid)`, `mark_message_read(uuid)`,
`edit_message(uuid, text)`, `delete_own_message(uuid)`, `get_message_reads(uuid)`,
`toggle_message_reaction(uuid, text)`, `react_to_message(uuid, text)`,
`set_conversation_favourite(uuid, boolean)`, `set_conversation_archived(uuid, boolean)`,
`get_unread_message_count()`, `get_messaging_privacy(uuid)`,
`update_messaging_privacy(text, boolean, boolean, boolean, boolean, boolean)`,
`update_presence()`, `discover_verified_members(text, text, text, text, integer, integer)`,
`conversation_can_send(uuid, uuid)`, `conversation_send_block_reason(uuid, uuid)`.

New:
- `get_message_reactions(p_message_ids uuid[])` returns reactions only for conversations the caller belongs to.
- `add_message_reaction(p_message uuid, p_emoji text)`.
- `remove_message_reaction(p_message uuid, p_emoji text)`.

All RPCs derive identity from `auth.uid()`, check conversation membership server-side, and have `EXECUTE` restricted to `authenticated`.

## 7. RLS policies updated

- Conversations: members read only their conversations (qualified outer table reference).
- Conversation members: users read only their own membership row.
- Messages: members read messages of their conversations.
- Message reads: readers see their own rows; senders see receipts only when the reader allows read receipts.
- Message attachments: participants read attachments of non-deleted messages.
- Privacy settings: own row select/insert/update.
- Message reactions: participants read reactions of non-deleted messages in their conversations; writes go through authorized RPCs.

No policy was disabled.

## 8. Frontend integration changes

- Reactions are loaded through `/conversations/messages/reactions`, which now calls the `get_message_reactions` RPC on the backend.
- A failed reaction load is still isolated: messages and conversation content still load, the error is shown, and "Retry reactions" retries without refreshing the page.
- After a successful reaction toggle, the stale reaction-load warning is cleared.
- Realtime subscriptions already exist for messages, message reads, reactions and typing/presence; inbox has retry and polling fallback. No frontend `supabase.rpc` call was found in messaging; messaging uses the backend REST API and Supabase Realtime/Storage.

Backend diagnostics:
- `messagingError` now logs the failing function name, real error code, message and details on the server.
- `PGRST202` and `42883` map to `MESSAGING_RPC_UNRESOLVED` with the function name and a reference to migration 0057.
- Missing columns map to `MESSAGING_SCHEMA_OUTDATED` with a reference to migration 0057.

## 9. Tests performed and actual results

Passed:
- `npm run typecheck -w backend`
- `npm run typecheck -w frontend`
- `npm run build -w backend`
- `npm run build -w frontend`
- `npx vitest run tests/messagingReactions.test.ts tests/phase6Routes.test.ts tests/phase6Validation.test.ts --root backend` -> 3 files, 59 tests passed.

Not performed here:
- No live Supabase connection is available in this environment, so migration 0057 has **not** been executed against the live project and live two-account tests (send, receive, reactions, read receipts, RLS denial, persistence, browser refresh) were not run.
- No browser is available, so the UI changes were not visually checked.

## 10. Manual Supabase Dashboard actions

1. Open the Supabase project `kzssijwxakagqervpids` -> SQL Editor -> New query.
2. Paste the full contents of `database/migrations/0057_messaging_complete_repair.sql` and click Run.
   - If you prefer CLI: `supabase db push` (with the project linked) or `psql <connection-string> -f database/migrations/0057_messaging_complete_repair.sql`.
3. After it succeeds, run the verification queries at the bottom of the file in the SQL Editor. All listed functions must have `authenticated_execute = true`, `message_reactions.emoji` must be NOT NULL, and the realtime table list must include `messages`, `message_reads`, `message_reactions`, `conversations`, `conversation_members`.
4. Refresh the PostgREST schema cache if the API still returns `PGRST202`: Dashboard -> Project Settings -> API -> Reload schema cache (or restart the API). The migration also runs `NOTIFY pgrst, 'reload schema'`.
5. Confirm Dashboard -> Authentication -> Providers/URL configuration and Realtime are enabled for the project. Realtime Authorization policies from 0034/0048 are re-applied by 0057 for direct-message channels.
6. Confirm the `public` schema is exposed in Dashboard -> Project Settings -> API -> Exposed schemas.
7. Test with two verified accounts: send/reply, add/remove reactions from both accounts, read receipts, and confirm an unrelated account cannot read the conversation. Test error recovery by temporarily renaming an RPC and restoring it, then using "Retry reactions".

## 11. Migration execution instructions

Run either:
- Only `0057_messaging_complete_repair.sql` if the project is at 0048 or earlier and 0049-0054 were not applied; or
- All pending migrations in order (`0049` -> `0052` -> `0053` -> `0054` -> `0057`) if using the migration tool.

Do not edit or overwrite earlier migration files. Migration 0057 is safe to run more than once.

## 12. Outstanding issues

- Live migration execution and two-account end-to-end verification remain to be done in the Supabase project; they could not be run from this workspace.
- Group conversation realtime authorization uses direct-message pair columns in existing 0034/0048 policies; direct messaging is repaired, but group realtime presence/broadcast policies may need a separate follow-up if group messaging is enabled in the UI.
- If the live database is missing migrations 0034/0035 (not just 0049-0054), the prerequisite check in 0057 will fail with a clear missing-function error; apply 0019-0048 first, then rerun 0057.
