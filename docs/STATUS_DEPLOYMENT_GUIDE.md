# Status updates deployment guide

## Migration review

Run these scripts in this exact order in the Supabase Dashboard SQL Editor:

1. [`0050_status_updates.sql`](../database/migrations/0050_status_updates.sql)
2. [`0051_status_visibility_and_schema_cache_fix.sql`](../database/migrations/0051_status_visibility_and_schema_cache_fix.sql)

Use the complete contents of each linked file, without editing the SQL in the Dashboard. Migration 0051 depends on the tables and function created by 0050. Do not run 0051 first.

The migrations use `IF NOT EXISTS`, `CREATE OR REPLACE`, and named-policy replacement for their own objects. They do not drop status tables or rewrite existing status rows. Migration 0050 does replace settings on the `diaspora-status-media` bucket if that bucket ID already exists, replaces its three specifically named policies, and deletes expired statuses plus old unreferenced status uploads when its cleanup function runs. Confirm that this bucket is reserved for this feature before applying 0050. The migration's bucket upsert sets it private with a 50 MiB limit and the listed MIME types.

Migration 0050 requires the existing Diaspora KE schema and functions from earlier migrations: `profiles`, `notification_preferences`, `connection_requests`, `conversations`, `messages`, `hidden_pair(uuid, uuid)`, `is_account_suspended(uuid)`, `is_messaging_restricted(uuid)`, `start_conversation(uuid)`, and `send_message(uuid, text)`, plus Supabase `auth` and `storage` schemas and the `supabase_realtime` publication. The repository contains these prerequisites in migrations 0015, 0016/0020, 0019, 0021, 0022/0035/0038/0045, and 0030. Production must have those migrations applied first. Migration 0050 creates no status-specific trigger; reply delivery calls the existing messaging functions.

Migration 0051 fixes a visibility bug in 0050: `EXCEPT_SELECTED` statuses otherwise become invisible to all non-owners. The exclusion list is checked before the visibility case, and the corrective branch now allows all other otherwise eligible viewers. Both files are needed for intended privacy behavior. Migration 0051 also sends `NOTIFY pgrst, 'reload schema'`.

## Apply and verify migration 0050

Open the intended Supabase project, choose **SQL Editor → New query**, paste all of `0050_status_updates.sql`, and run it. A successful editor result is not sufficient by itself. Run the catalog checks below and confirm the expected rows. Each query inspects actual catalog state.

### Tables and RLS

Expected: seven rows, all with `rowsecurity = true`.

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

### Key columns

Expected: all listed rows present. This checks the fields used by the status API and cleanup.

```sql
select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and (table_name, column_name) in (
    ('statuses', 'user_id'), ('statuses', 'status_type'),
    ('statuses', 'media_path'), ('statuses', 'visibility_status'),
    ('statuses', 'created_at'), ('statuses', 'expires_at'),
    ('status_views', 'status_id'), ('status_views', 'viewer_id'),
    ('status_reactions', 'status_id'), ('status_reactions', 'reaction_type'),
    ('status_replies', 'conversation_id'), ('status_replies', 'message_id'),
    ('status_privacy_settings', 'visibility_status'),
    ('status_privacy_allowed_members', 'allowed_user_id'),
    ('status_privacy_exclusions', 'excluded_user_id')
  )
order by table_name, column_name;
```

### Foreign keys and indexes

Expected: the FK query returns status dependencies on `auth.users`, status child rows, and existing messaging rows. The index query includes all listed names.

```sql
select conrelid::regclass as table_name, conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where contype = 'f'
  and conrelid in (
    'public.statuses'::regclass, 'public.status_views'::regclass,
    'public.status_reactions'::regclass, 'public.status_replies'::regclass,
    'public.status_privacy_settings'::regclass,
    'public.status_privacy_allowed_members'::regclass,
    'public.status_privacy_exclusions'::regclass
  )
order by table_name::text, conname;

select tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and indexname in (
    'statuses_media_path_unique', 'statuses_user_created_idx', 'statuses_expires_idx',
    'status_views_status_idx', 'status_views_viewer_idx',
    'status_reactions_status_idx', 'status_replies_status_idx',
    'status_replies_sender_idx', 'status_privacy_allowed_owner_idx',
    'status_privacy_exclusions_owner_idx'
  )
order by tablename, indexname;
```

### Functions, policies, storage, realtime and cleanup

Expected: all 13 status functions listed by name; status policies include the four public-table policies below; storage has a private bucket and three named policies; realtime includes `statuses`, `status_reactions`, and `status_views`. The cron query may return no row if pg_cron is unavailable or scheduling was rejected (0050 emits a notice in that case).

```sql
select p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'can_publish_status', 'status_can_view', 'get_my_status_privacy',
    'update_status_privacy', 'publish_status', 'list_status_feed',
    'get_status_detail', 'record_status_view', 'get_status_viewers',
    'toggle_status_reaction', 'delete_own_status', 'reply_to_status',
    'cleanup_expired_statuses'
  )
order by p.proname;

select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where (schemaname = 'public' and tablename in (
         'statuses', 'status_views', 'status_reactions', 'status_replies'
       ))
   or (schemaname = 'storage' and tablename = 'objects'
       and policyname like 'status media:%')
order by schemaname, tablename, policyname;

select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'diaspora-status-media';

select schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
  and tablename in ('statuses', 'status_reactions', 'status_views')
order by tablename;

select jobid, jobname, schedule, command, active
from cron.job
where jobname = 'diaspora-cleanup-expired-statuses';
```

The `cron.job` query requires the `cron` schema. If it errors because that schema is absent, pg_cron is not available; use the backend scheduler below. If any table, policy, function or bucket check is missing, stop before running 0051 and share the SQL Editor error and query results. Do not blindly rerun against an unexplained partial schema.

## Apply migration 0051 and refresh the API

After the 0050 checks pass, run all of `0051_status_visibility_and_schema_cache_fix.sql`. It should finish without SQL errors. Its visibility function should remain executable by `authenticated` and not by `anon` or `public`.

Check its definition and grants:

```sql
select pg_get_functiondef('public.status_can_view(uuid)'::regprocedure);
select has_function_privilege('authenticated', 'public.status_can_view(uuid)', 'EXECUTE')
         as authenticated_can_execute,
       has_function_privilege('anon', 'public.status_can_view(uuid)', 'EXECUTE')
         as anon_can_execute;
```

Expected: the function definition contains `when 'EXCEPT_SELECTED' then true`, with exclusions checked earlier; authenticated is true and anon is false. The SQL Editor command in 0051 requests a PostgREST reload. Also use **Project Settings → API → Reload schema** (wording may appear as a schema cache reload action) if available in the project dashboard.

From the app, sign in and open `/status`. The backend readiness endpoint checks the status tables/functions and storage bucket. It must report every check ready. A `STATUS_SCHEMA_MISSING`, `STATUS_SCHEMA_OUTDATED`, or `STATUS_FUNCTIONS_MISSING` response means the catalog checks or API reload still need attention; do not suppress the error.

## Automatic expiration

Rows are hidden once server-side `expires_at <= now()` even if physical cleanup has not run. The migration attempts to schedule `cleanup_expired_statuses(200)` every 15 minutes when pg_cron is available. Confirm a row with `active = true` in `cron.job`. The cleanup safely removes only expired rows, and removes media only when no status still refers to it; it also removes unreferenced status uploads older than 24 hours. Check `cron.job_run_details` for recent failures if the job exists but is not making progress.

If pg_cron is unavailable, the repository already has the backend fallback command:

```sh
npm run statuses:cleanup -w backend
```

Run it from the repository root on the backend host every 15 minutes. Set the backend's existing `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` environment variables in the host's secret manager; never put the service role key in frontend variables. For a Linux cron host, an example entry is:

```cron
*/15 * * * * cd /srv/diaspora-ke && npm run statuses:cleanup -w backend >> /var/log/diaspora-status-cleanup.log 2>&1
```

Use the actual deployment checkout path and configure log rotation. Verify one successful run in scheduler logs. The current worker logs success and failure and exits nonzero on failure. Do not report cleanup as scheduled until either `cron.job` is active or the external scheduler has a verified successful run.

## Application checks after deployment

Use two verified test accounts. Confirm text, photo, and video publication; media upload and playback; feed persistence after reload; allowed and excluded audiences; a reaction; a private reply in messaging; owner-only viewer lists; deletion; and expiry. Test on desktop and mobile. Confirm the readiness endpoint succeeds and the old setup error is gone. These live account and Supabase checks require the deployed project and credentials and have not been performed from this local workspace.
