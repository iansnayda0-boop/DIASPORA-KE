# Status RPC diagnostics

## Finding from the configured project

Both local app configurations point to project reference `kzssijwxakagqervpids`. The frontend and backend URL hosts match. No key values are included here.

A read-only request to that project's REST RPC endpoint using the configured **public/anonymous key** returned HTTP 404 / `PGRST202` for `public.status_can_view(p_status)`. That request runs as `anon`. Migration 0050 explicitly revokes this function from `anon` and grants it to `authenticated`, so this public-key result is expected and does **not** establish whether the function is missing for authenticated users. The app readiness check uses the signed-in user's token through the backend (`createUserClient`), so the authenticated request's actual response is still needed to establish the deployed root cause.

`PGRST202` means the current API request could not resolve the RPC name and supplied parameter in PostgREST's schema cache. By itself, it cannot distinguish a missing database function, an incorrect signature or parameter name, a schema exposure issue, or a cache that has not loaded the function. `42501` is a permission failure, `42883` is a database function-resolution failure, and transport errors are handled separately by the backend.

## Local function inventory

The only status RPC definitions in the repository are in migrations 0050 and 0051. All are defined in `public`, use `SECURITY DEFINER`, and set `search_path = public, pg_temp`. Migration 0051 recreates `status_can_view(uuid)` with the same signature and adds the `EXCEPT_SELECTED` visibility case.

| SQL function | Signature → return | EXECUTE roles from 0050 | Caller / use |
| --- | --- | --- | --- |
| `can_publish_status` | `()` → `boolean` | `authenticated` | Storage upload policy; SQL check during `publish_status` |
| `status_can_view` | `(uuid)` → `boolean` | `authenticated` | Readiness RPC in `status.service.ts`; RLS and storage visibility policies |
| `get_my_status_privacy` | `()` → `jsonb` | `authenticated` | `status.repository.ts` `getMyStatusPrivacyRpc` |
| `update_status_privacy` | `(text, uuid[], uuid[])` → `jsonb` | `authenticated` | `updateStatusPrivacyRpc`; args `p_visibility`, `p_allowed`, `p_excluded` |
| `publish_status` | `(text, text, text, text, bigint, numeric, text, text, jsonb)` → `public.statuses` | `authenticated` | `publishStatusRpc`; all nine `p_*` args are sent by name |
| `list_status_feed` | `()` → table of status feed fields | `authenticated` | `listStatusFeedRpc` |
| `get_status_detail` | `(uuid)` → table of status feed fields | `authenticated` | `getStatusDetailRpc`; `p_status` |
| `record_status_view` | `(uuid)` → `timestamptz` | `authenticated` | `recordStatusViewRpc`; `p_status` |
| `get_status_viewers` | `(uuid)` → table `(viewer_id uuid, full_name text, username text, avatar_path text, viewed_at timestamptz)` | `authenticated` | `getStatusViewersRpc`; `p_status` |
| `toggle_status_reaction` | `(uuid, text)` → `setof public.status_reactions` | `authenticated` | `toggleStatusReactionRpc`; `p_status`, `p_reaction` |
| `delete_own_status` | `(uuid)` → `boolean` | `authenticated` | `deleteOwnStatusRpc`; `p_status` |
| `reply_to_status` | `(uuid, text)` → table `(reply_id uuid, conversation_id uuid, message_id uuid, created_at timestamptz)` | `authenticated` | `replyToStatusRpc`; `p_status`, `p_content` |
| `cleanup_expired_statuses` | `(integer)` → `integer` | `service_role` | `backend/src/scripts/cleanupStatuses.ts`; `p_limit` |

The first 12 functions are revoked from `PUBLIC` and `anon`; `cleanup_expired_statuses` is additionally revoked from `authenticated`. No frontend status component calls Supabase RPC directly: the frontend calls the backend status routes, and the backend uses authenticated Supabase clients. The cleanup script uses the backend-only service-role client.

## Verify actual deployed definitions in SQL Editor

In the intended project's Dashboard, open **SQL Editor**. First verify migration history table availability. Manually executed SQL Editor migrations may not be recorded in Supabase CLI migration history, so catalog results are authoritative for object existence.

```sql
select to_regclass('supabase_migrations.schema_migrations') as migration_history_table;
```

If that table exists, inspect records for 0050 and 0051:

```sql
select version, name
from supabase_migrations.schema_migrations
where version::text in ('0050', '0051')
order by version;
```

No rows do not prove the migrations were not run manually. Next inspect the exact expected signatures, actual result types, security mode, volatility, safe search path and grants:

```sql
with expected(signature) as (values
  ('public.can_publish_status()'),
  ('public.status_can_view(uuid)'),
  ('public.get_my_status_privacy()'),
  ('public.update_status_privacy(text,uuid[],uuid[])'),
  ('public.publish_status(text,text,text,text,bigint,numeric,text,text,jsonb)'),
  ('public.list_status_feed()'),
  ('public.get_status_detail(uuid)'),
  ('public.record_status_view(uuid)'),
  ('public.get_status_viewers(uuid)'),
  ('public.toggle_status_reaction(uuid,text)'),
  ('public.delete_own_status(uuid)'),
  ('public.reply_to_status(uuid,text)'),
  ('public.cleanup_expired_statuses(integer)')
)
select e.signature as expected_signature,
       p.oid::regprocedure as actual_signature,
       n.nspname as schema_name,
       pg_get_function_arguments(p.oid) as arguments,
       pg_get_function_result(p.oid) as result_type,
       p.prosecdef as security_definer,
       p.provolatile as volatility,
       p.proconfig as function_settings,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute,
       pg_get_functiondef(p.oid) as definition
from expected e
left join pg_proc p on p.oid = to_regprocedure(e.signature)
left join pg_namespace n on n.oid = p.pronamespace
order by e.signature;
```

Expected: 13 rows, no null `actual_signature`, all `schema_name = 'public'`, all `security_definer = true`, and `function_settings` includes `search_path=public, pg_temp`. The first 12 should have `authenticated_execute = true` and `anon_execute = false`; cleanup should have `service_role_execute = true`, `authenticated_execute = false`, and `anon_execute = false`. If a configured Supabase role name is absent, that query will error; inspect `pg_roles` and use the project's actual role setup.

Inspect effective ACL entries independently:

```sql
select routine_schema, routine_name, grantee, privilege_type, is_grantable
from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name in (
    'can_publish_status', 'status_can_view', 'get_my_status_privacy',
    'update_status_privacy', 'publish_status', 'list_status_feed',
    'get_status_detail', 'record_status_view', 'get_status_viewers',
    'toggle_status_reaction', 'delete_own_status', 'reply_to_status',
    'cleanup_expired_statuses'
  )
order by routine_name, grantee;
```

Inspect dependencies PostgreSQL records for these functions. SQL and PL/pgSQL bodies should also be reviewed from `pg_get_functiondef` above because not every body reference is represented in `pg_depend`.

```sql
select p.oid::regprocedure as function_signature,
       d.deptype as dependency_type,
       d.refobjid::regclass as referenced_relation
from pg_depend d
join pg_proc p
  on d.classid = 'pg_proc'::regclass
 and d.objid = p.oid
where d.refclassid = 'pg_class'::regclass
  and p.pronamespace = 'public'::regnamespace
  and p.proname in (
    'can_publish_status', 'status_can_view', 'get_my_status_privacy',
    'update_status_privacy', 'publish_status', 'list_status_feed',
    'get_status_detail', 'record_status_view', 'get_status_viewers',
    'toggle_status_reaction', 'delete_own_status', 'reply_to_status',
    'cleanup_expired_statuses'
  )
order by function_signature::text, referenced_relation::text;
```

Check the 0050 tables and RLS, especially because function installation depends on them:

```sql
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in (
    'statuses', 'status_views', 'status_reactions', 'status_replies',
    'status_privacy_settings', 'status_privacy_allowed_members',
    'status_privacy_exclusions'
  )
order by tablename;
```

Expected: seven rows with RLS enabled. Migration 0050 also depends on existing `profiles`, `notification_preferences`, `connection_requests`, `conversations`, `messages`, and these functions: `hidden_pair(uuid,uuid)`, `is_account_suspended(uuid)`, `is_messaging_restricted(uuid)`, `start_conversation(uuid)`, `send_message(uuid,text)`. Confirm any missing dependency before applying a status migration.

## Verify function invocation and API exposure

The readiness call is `client.rpc('status_can_view', { p_status: '00000000-0000-0000-0000-000000000000' })`. Migration 0051 defines `public.status_can_view(p_status uuid)` and grants it to `authenticated`, so the local name, parameter name, and type match. The empty UUID should return `false` if the function executes; it must not return a function-resolution error.

For the feed failure specifically, `listStatusFeedRpc` calls `client.rpc('list_status_feed', {})`. The expected SQL signature is `public.list_status_feed()` with **no arguments**. Its result is a table with 22 columns in this order: `status_id uuid`, `owner_id uuid`, `full_name text`, `username text`, `avatar_path text`, `status_type text`, `content text`, `caption text`, `media_path text`, `media_mime_type text`, `media_size_bytes bigint`, `media_duration_seconds numeric`, `background_style text`, `text_style jsonb`, `visibility_status text`, `created_at timestamptz`, `expires_at timestamptz`, `is_mine boolean`, `is_viewed boolean`, `viewer_count bigint`, `reaction_count bigint`.

Run this focused preflight query first. Expected: exactly one row, schema `public`, no arguments, the listed 22-column table result, `SECURITY DEFINER = true`, `authenticated_execute = true`, and `anon_execute = false`.

```sql
select p.oid::regprocedure as signature,
       n.nspname as schema_name,
       pg_get_function_arguments(p.oid) as arguments,
       pg_get_function_result(p.oid) as result_type,
       p.prosecdef as security_definer,
       p.proconfig as function_settings,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where p.oid = to_regprocedure('public.list_status_feed()');
```

If this returns no row, or returns a definition that does not match the reviewed 0050 body, the following is the exact corrective SQL for the feed function. It does not modify status rows. It only selects active rows visible to `auth.uid()`, limits the response to 500 rows, and includes viewer/reaction metadata as defined in 0050. Run only after the seven status tables exist and `status_can_view(uuid)` is verified. If the preflight finds the same zero-argument signature with an incompatible return type, stop: PostgreSQL will reject replacing its return shape, and dependencies must be checked before a separate migration is designed.

```sql
create or replace function public.list_status_feed()
returns table (
  status_id uuid,
  owner_id uuid,
  full_name text,
  username text,
  avatar_path text,
  status_type text,
  content text,
  caption text,
  media_path text,
  media_mime_type text,
  media_size_bytes bigint,
  media_duration_seconds numeric,
  background_style text,
  text_style jsonb,
  visibility_status text,
  created_at timestamptz,
  expires_at timestamptz,
  is_mine boolean,
  is_viewed boolean,
  viewer_count bigint,
  reaction_count bigint
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    s.id,
    s.user_id,
    p.full_name,
    p.username,
    p.avatar_path,
    s.status_type,
    s.content,
    s.caption,
    s.media_path,
    s.media_mime_type,
    s.media_size_bytes,
    s.media_duration_seconds,
    s.background_style,
    s.text_style,
    s.visibility_status,
    s.created_at,
    s.expires_at,
    s.user_id = auth.uid(),
    exists (
      select 1 from public.status_views v
      where v.status_id = s.id and v.viewer_id = auth.uid()
    ),
    case when s.user_id = auth.uid() then (
      select count(*) from public.status_views v where v.status_id = s.id
    ) else null end,
    (select count(*) from public.status_reactions r where r.status_id = s.id)
  from public.statuses s
  left join public.profiles p on p.user_id = s.user_id
  where auth.uid() is not null
    and s.expires_at > now()
    and public.status_can_view(s.id)
  order by s.created_at desc, s.id desc
  limit 500;
$$;

revoke all on function public.list_status_feed() from public, anon;
grant execute on function public.list_status_feed() to authenticated;
notify pgrst, 'reload schema';
```

The query's authorization path depends on `status_can_view`, which applies the account eligibility, block, audience and expiration checks. Do not grant this feed function to `anon` or `PUBLIC`.

In Dashboard **Project Settings → Data API**, confirm `public` is among the exposed schemas. Do not expose a private schema. The function catalog query above must show the function in `public`, and the `authenticated` grant must be present. Use the actual signed-in session for the app probe; an anonymous-key-only probe is not a valid test of this grant. Supabase's current PGRST202 guidance likewise checks the argument keys, function signature, exposed schema, and then cache reload in that order ([PGRST202 guide](https://supabase.com/kb/troubleshooting/postgrest-error-pgrst202-could-not-find-the-function-in-the-schema-cache-a668cf)).

If the dashboard shows `public` exposed but the API still rejects it, inspect whether the authenticator role has a manual schema configuration override:

```sql
select rolname, rolconfig
from pg_roles
where rolname = 'authenticator';
```

If `rolconfig` contains `pgrst.db_schemas`, reconcile that override with the Dashboard's exposed schema setting; do not overwrite the list without checking every API schema the project needs.

## Repair only what the checks prove

1. If the seven 0050 tables or required prerequisites are missing, apply the complete 0050 migration first. It creates the status tables, functions, grants, RLS and storage configuration; do not paste only one function from it.
2. If 0050 objects exist but `status_can_view(uuid)` is missing or its definition does not include the intended visibility logic, apply the complete 0051 migration. It uses `CREATE OR REPLACE`, sets the intended security properties and grant, and fixes `EXCEPT_SELECTED` handling.
3. If the function exists in `public` with the correct signature and ACL but authenticated API calls still yield PGRST202, verify `public` is exposed and then run the supported SQL Editor reload command ([Supabase reload instructions](https://supabase.com/kb/troubleshooting/refresh-postgrest-schema)):

```sql
notify pgrst, 'reload schema';
```

Do not add a guessed 0052 migration or grant `anon`/`PUBLIC` access. Neither is justified until the catalog checks identify a defect. Re-run the catalog checks, then click **Try again** while signed in. A successful readiness check should report database, functions and storage available.

## Remaining live verification

This workspace can verify local source and reach the project's REST host, but it does not have an authenticated test user's access token, direct PostgreSQL access, or a Supabase SQL execution/Management connection. Therefore the authenticated `PGRST202` source, deployed catalog, migration application state, function privileges, and end-to-end status actions still require the SQL Editor/catalog output and signed-in readiness response. The anonymous probe above is not sufficient to claim a deployed root cause.
