# Messaging reaction repair

## Root cause

Migration 0040 creates `public.message_reactions` with a `reaction` column containing legacy identifiers such as `LIKE` and `LOVE`. Migration 0049 later declares the same table with an `emoji` column using `CREATE TABLE IF NOT EXISTS`. On databases that already ran 0040, that statement is a no-op and does not add `emoji`; 0049's new RPC and the backend query nevertheless use `emoji`. The reaction query therefore fails against the schema produced by the repository's migration order.

The conversation page also loaded conversation details and messages using one `Promise.all`. Message retrieval itself loaded reactions in that same failure path. A reaction query error rejected the whole message request, which made the page report the conversation as unavailable even when the conversation RPC succeeded.

## Deploy

Apply [`0052_messaging_reactions_schema_repair.sql`](../../database/migrations/0052_messaging_reactions_schema_repair.sql) after earlier numbered migrations have been deployed (including 0049; in this repository it follows 0051). It adds/backfills `emoji` where needed, retains the legacy `reaction` values and RPC compatibility, removes only duplicate rows that would become the same visible reaction for the same user/message (`LIKE` and `THUMBS_UP` both become `👍`), ensures the emoji unique key, restores the authenticated participant read policy, updates reaction functions, and reloads PostgREST. It does not delete messages or conversations.

The migration is repeatable. Run it in Supabase SQL Editor for a manual deploy, or apply it through the existing migration workflow. Do not mark it deployed until the catalog queries below return the expected state.

## Verify reaction schema and permissions

```sql
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'message_reactions'
order by ordinal_position;

select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.message_reactions'::regclass
order by conname;

select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'message_reactions'
order by indexname;

select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'message_reactions';

select p.oid::regprocedure as signature,
       pg_get_function_result(p.oid) as result_type,
       p.prosecdef as security_definer,
       p.proconfig as function_settings,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
where p.oid in (
  to_regprocedure('public.toggle_message_reaction(uuid,text)'),
  to_regprocedure('public.react_to_message(uuid,text)')
);
```

Expected: `message_reactions.emoji` is non-null; `message_id`, `user_id`, and `emoji` have a unique key; the participant read policy is enabled; both functions are `SECURITY DEFINER` with `search_path=public, pg_temp`; authenticated can execute and anon cannot. On an upgraded 0040 table, the legacy `reaction` column remains nullable so old rows and callers are not silently discarded.

Verify that Realtime includes the reaction table:

```sql
select schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
  and tablename = 'message_reactions';
```

Expected: one row.

## Inspect the reported conversation

Run as an authorized administrator in SQL Editor. Compare the returned `user_id` values with the signed-in account's user ID. This query is read-only and does not expose conversation text.

```sql
select c.id,
       c.conversation_type,
       c.status,
       cm.user_id as participant_user_id,
       cm.joined_at,
       (select count(*)
          from public.messages m
         where m.conversation_id = c.id) as message_count
from public.conversations c
left join public.conversation_members cm on cm.conversation_id = c.id
where c.id = '6959785f-6b28-4e75-a0ac-b7050360efdf'::uuid
order by cm.joined_at nulls last, cm.user_id;
```

No rows means that conversation ID is absent in the selected Supabase project. Rows with a different participant list mean the signed-in user is not a member; do not add them or move messages to make the URL open. If the signed-in user is a participant, use the app's authenticated request to `/api/conversations/<id>` and `/api/conversations/<id>/messages`; database administrator results alone do not prove that the caller's RLS/access path succeeds.

## Application verification

After deploying the backend and frontend changes, open the direct conversation URL. Conversation and message history should load even if reaction retrieval fails. A reaction failure appears in its own alert with **Retry reactions**, which calls the authenticated batch reaction endpoint without reloading conversation details. Then verify one reaction toggle and the `message_reactions` Realtime update with two real member sessions.

Live Supabase catalog and two-account checks have not been run from this repository workspace.
