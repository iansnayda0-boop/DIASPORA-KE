# Diaspora KE Status Updates — Repair Report

Date: 2026-12-30

## A. Root cause of the original error

Live checks against the configured Supabase project (`kzssijwxakagqervpids`) showed:

- `GET /rest/v1/statuses` returned `404 PGRST205` ("Could not find the table
  `public.statuses` in the schema cache").
- `POST /rest/v1/rpc/list_status_feed` returned `404 PGRST202` ("Could not find
  the function").
- `status_views`, `status_reactions`, `status_replies` and
  `status_privacy_settings` all returned `404`.
- `notification_preferences` returned `200`, so the API schema cache is working
  and the status objects are genuinely absent.
- The `diaspora-status-media` bucket did not exist.

So migration `0050_status_updates.sql` was **never applied** to the live
project. The backend maps missing tables and missing RPCs to the generic
message "Status updates are not set up yet. Apply migration 0050 and refresh
the database schema cache." The frontend maps a missing storage bucket to
"Status media storage is not set up yet."

## B. Migration 0050 inspection

`database/migrations/0050_status_updates.sql` creates:

- `notification_preferences.statuses` column.
- Privacy tables: `status_privacy_settings`,
  `status_privacy_allowed_members`, `status_privacy_exclusions`.
- `statuses` with `id`, `user_id`, `status_type`, `content`, `media_path`,
  `media_mime_type`, `media_size_bytes`, `media_duration_seconds`, `caption`,
  `background_style`, `text_style`, `visibility_status`, `created_at`,
  `expires_at`, `updated_at`, constraints for type, shape, lengths, image
  10 MB, video 50 MB / 60 seconds, and indexes (unique `media_path`).
- `status_views` with unique `(status_id, viewer_id)`.
- `status_reactions` with unique `(status_id, user_id)` and 6 allowed emoji.
- `status_replies` referencing `statuses`, `conversations` and `messages`
  (reuses the existing messaging functions).
- SQL functions: `can_publish_status`, `status_can_view`,
  `get_my_status_privacy`, `update_status_privacy`, `publish_status`,
  `list_status_feed`, `get_status_detail`, `record_status_view`,
  `get_status_viewers`, `toggle_status_reaction`, `delete_own_status`,
  `reply_to_status`, `cleanup_expired_statuses`.
- RLS on all seven tables, grants only to `authenticated`, no direct client
  writes.
- Private bucket `diaspora-status-media` with size/MIME limits and storage
  policies.
- Realtime publication entries and an optional `pg_cron` cleanup job every
  15 minutes.

The migration is compatible with existing auth/profile/messaging objects
(`start_conversation(uuid)` and `send_message(uuid, text, uuid default null)`
exist in migrations 0045 and 0035).

### Bug found in 0050

`public.status_can_view()` checked exclusions before a `CASE` on
`visibility_status`, but the `CASE` had no branch for `'EXCEPT_SELECTED'`.
Every non-excluded viewer therefore got `false` for statuses set to
"Hide from selected members".

## C. Migration status

Migration 0050 was **missing on the live database** (not partially applied).
It exists in the repository and has not been applied to the live project.

## D. Corrective migration

Added `database/migrations/0051_status_visibility_and_schema_cache_fix.sql`:

- Replaces `public.status_can_view(uuid)` with the corrected
  `'EXCEPT_SELECTED' then true` branch.
- Keeps the execute grants for `authenticated`.
- Runs `notify pgrst, 'reload schema';`.

No existing migration was edited.

## E. Database tables, indexes, relationships, RLS

All defined in 0050 as listed in section B. Apply 0050 then 0051 to create
them. The unique index `statuses_media_path_unique` and unique constraints on
views/reactions/privacy lists prevent duplicates. All owner references use
`auth.users(id)`, matching existing profiles and messaging.

## F. RLS policies

Defined in 0050: select-only access for clients on status tables, with
visibility enforced by `status_can_view`; viewer lists and analytics only for
the owner (`get_status_viewers`); writes only through `SECURITY DEFINER` RPCs;
storage read for authorized viewers, insert only into the caller's own
`<uid>/<draft>/<file>` path, delete only for unlinked orphan uploads.

## G. Schema cache

`0051` issues `notify pgrst, 'reload schema';`. After both migrations run,
verify with the queries at the end of 0050 and retry the app. If PostgREST
still reports missing objects, use Supabase Dashboard → Settings → API →
Reload schema (or wait ~10 seconds).

## H. Storage bucket

The private bucket `diaspora-status-media` was created on the live project
with `file_size_limit = 52428800` and MIME types `image/jpeg`, `image/png`,
`image/webp`, `video/mp4`, `video/webm`, `video/quicktime` (verified by
`GET /storage/v1/bucket/diaspora-status-media` → 200). Migration 0050 also
upserts it idempotently.

## I. Storage policies

Created by migration 0050 (see section F). They are not active until 0050 is
applied.

## J. Frontend changes

- `statusService.ts`: upload errors now distinguish missing bucket, expired
  session, permission denial, file type, file size, duplicate upload and
  storage server failure. Added `getStatusReadiness()`.
- `StatusPage.tsx`: the **Try again** button now checks auth, status tables,
  status functions and the media bucket through `/api/statuses/readiness`,
  shows the real failing check, and reloads the feed only when all checks pass.
- `types.ts`: readiness result types.

## K. Backend changes

- `status.repository.ts`: new `statusError()` classifies missing table,
  missing column, missing function, permission denied, invalid session,
  schema cache/connection failures separately, with development diagnostics
  logged with code/message/details. Added `checkStatusStorageBucket()`.
- `status.service.ts` / controller / routes: new
  `GET /api/statuses/readiness` (authenticated) for the Try Again flow.
- `supabaseErrors.ts`: exported `messageCode` for reuse.

## L. Verification performed

- Backend and frontend TypeScript type checks: passed.
- Backend status test file: 17/17 passed.
- Live bucket creation and read-back: passed.
- Live database check: status tables/RPCs are still missing because no SQL
  connection, Supabase CLI, or Management API token is available in this
  environment. PostgREST cannot run DDL.

## M. Required manual step (complete SQL)

Run these in the Supabase Dashboard → SQL Editor for project
`kzssijwxakagqervpids`, in order:

1. `database/migrations/0050_status_updates.sql` (full file).
2. `database/migrations/0051_status_visibility_and_schema_cache_fix.sql`
   (full file; ends with `notify pgrst, 'reload schema';`).
3. If the API still reports missing objects, reload the schema cache from
   Settings → API, or run `notify pgrst, 'reload schema';` again.
4. Run the verification queries at the end of `0050_status_updates.sql`.
5. Expiration cleanup:
   - If `pg_cron` is available, 0050 schedules
     `diaspora-cleanup-expired-statuses` every 15 minutes.
   - Otherwise schedule `npm run statuses:cleanup -w backend` every 15 minutes
     from a server cron/task scheduler.

## N. Unverified items

Two-account end-to-end tests (text, photo, video, views, reactions, replies,
privacy, expiration, refresh persistence) cannot pass until the SQL is
applied to the live project. The status UI was not viewed in a browser in this
session.
