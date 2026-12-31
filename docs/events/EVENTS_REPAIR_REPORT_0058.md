# Diaspora KE Events Repair Report (Migration 0058)

Date: 2026-12-31

## 1. Root cause of "The event tables are not set up on the server yet"

The Events frontend and backend were already implemented. The message comes from `backend/src/modules/events/event.repository.ts`. It was returned for **any** missing event table or unresolved event RPC.

The live database is missing or has stale event objects from the event migrations:
- 0013 event tables and constraints
- 0014 event RPCs
- 0017 event RLS and grants
- 0018 event image buckets and storage policies
- 0038 event registration statuses, waitlists, approval, announcements, saved events, moderation and category administration

In particular, the backend calls the 20-argument `create_event` added by 0038 and reads `registration_requires_approval`, `waitlist_enabled`, `registration_status` and the saved/announcement tables. If 0038 (or earlier event migrations) was not applied, PostgREST returns `PGRST202` or a missing column/table error, and the old error handler showed the same "tables are not set up" text.

## 2. Existing database objects discovered

- `database/migrations/0013_event_schema.sql`: `event_categories`, `events`, `event_attendees`, indexes and constraints.
- `database/migrations/0014_event_functions.sql`: `event_can_view`, `can_manage_event`, folder helpers, attendee count trigger, `create_event`, `cancel_event`, `rsvp_event`, `cancel_rsvp`, `list_event_attendees`, `list_event_countries`, `list_event_cities`.
- `database/migrations/0017_event_and_connection_rls.sql`: event RLS, column grants, community guard trigger, `event_meeting_link`, attendee and category policies.
- `database/migrations/0018_event_storage.sql`: `event-posters` and `event-covers` buckets plus storage policies.
- `database/migrations/0038_advanced_community_connectivity.sql` (events section): registration status enum, approval/waitlist columns, featured/moderation columns, updated `create_event`, `rsvp_event`, `cancel_rsvp`, `review_event_registration`, `list_event_attendees`, `event_saved_items`, `event_announcements`, `create_event_announcement`, moderation and category admin functions.
- Existing Events frontend pages and backend routes/controller/service/repository/validation.
- Existing `notifications` table with category `EVENTS` (used instead of a duplicate event notifications table).
- Existing `event_saved_items` table (equivalent to favourites; no duplicate favourites table created).

## 3. Missing database objects created or repaired

New migration: `database/migrations/0058_events_complete_repair.sql`

It consolidates and re-applies the event parts of 0013, 0014, 0018, 0038 and the event RLS from 0017/0028, and adds:

- `event_comments`: event comments and replies, soft delete, content constraints, indexes, RLS policies, and RPCs `add_event_comment`, `delete_event_comment`, `list_event_comments`.
- `event_images`: gallery/cover/poster image metadata table with RLS policies for organizers and event visibility.
- Reasserted complete column-level `SELECT` and `UPDATE` grants on `events`, including the 0038 columns.
- Reasserted RLS on `events`, `event_attendees`, `event_categories`, `event_saved_items`, `event_announcements`, `event_comments`, `event_images`.
- Restrictive suspended-account policies from 0028.
- Reasserted RPC `EXECUTE` grants for `authenticated` only.
- Stage buckets and storage policies via 0018 (`event-posters` and `event-covers`).
- Prerequisite checks at the start and final verification checks at the end.
- `notify pgrst, 'reload schema';`.

No existing table or row is dropped. All definitions are repeatable.

## 4. Database functions covered

- `create_event` (20 arguments with approval/waitlist flags)
- `cancel_event`
- `rsvp_event` (row lock on the event, server-side capacity, approval and waitlist handling)
- `cancel_rsvp` (waitlist promotion and notification)
- `review_event_registration`
- `list_event_attendees`
- `list_event_countries`, `list_event_cities`
- `event_can_view`, `can_manage_event`, `can_manage_event_folder`, `can_view_event_folder`
- `event_meeting_link`
- `create_event_announcement`
- `moderation_set_event_hidden`
- `admin_event_categories`, `admin_save_event_category`, `admin_set_event_featured`
- `add_event_comment`, `delete_event_comment`, `list_event_comments`

All security-definer functions derive identity from `auth.uid()` and check permissions on the server.

## 5. Backend changes

`backend/src/modules/events/event.repository.ts`:
- Logs the failing function name and the real PostgREST/PostgreSQL code, message and details on the server.
- Maps `PGRST202` / `42883` to `EVENT_RPC_UNRESOLVED` with the function name and migration 0058.
- Maps missing columns to `EVENT_SCHEMA_OUTDATED`.
- Maps missing tables to `EVENT_TABLES_MISSING` with a message that says to apply migration 0058.
- Passes the RPC name into error mapping for every `callRpc` call and `event_meeting_link`.

`backend/tests/phase8AdvancedConnectivity.test.ts`:
- Added tests for unresolved RPC, missing table and missing column error mapping.

No frontend form structure was changed. Existing frontend already covers event creation/editing, discovery/search/filter, registration/cancellation, save/favourite, organizer attendee management, announcements, moderation and image upload.

## 6. Tests performed and actual results

Passed:
- `npm run typecheck -w backend`
- `npm run build -w backend`
- `npx vitest run tests/phase8AdvancedConnectivity.test.ts --root backend` -> 31 tests passed
- `npm test -w frontend -- src/features/events/events.test.ts` -> 5 tests passed

Not performed:
- Migration 0058 was **not** executed against the live Supabase project because no database connection is available here.
- No live two-account browser tests were run.

## 7. Manual Supabase steps

1. Open Supabase project `kzssijwxakagqervpids` -> SQL Editor -> New query.
2. Paste the full contents of `database/migrations/0058_events_complete_repair.sql` and click Run.
   - Alternative CLI: `supabase db push` or `psql <connection-string> -f database/migrations/0058_events_complete_repair.sql`.
3. The migration ends with verification DO blocks. Read any raised error; it names the missing prerequisite or object. If a prerequisite is missing, apply the base migrations before 0058 and run 0058 again.
4. Reload the PostgREST schema cache if needed: Project Settings -> API -> Reload schema cache. The migration also runs `NOTIFY pgrst, 'reload schema'`.
5. Confirm Dashboard -> Storage has `event-posters` and `event-covers` buckets and that Dashboard -> Project Settings -> API exposes the `public` schema.
6. Test with two verified accounts:
   - Account A creates an event, uploads a poster/cover, and sees it in discovery.
   - Account B searches/filters, opens the event and registers.
   - Account A sees the registration, edits the event, and both accounts see the update.
   - Test a limited-capacity event and confirm later registration is waitlisted or rejected.
   - Account A cancels the event and confirm it no longer appears as upcoming.
   - Refresh the browser and confirm event, image, and registration persist.

## 8. Outstanding items

- Live migration execution and two-account testing remain for the Supabase project.
- Database support for event comments and gallery images is added by 0058, but no new frontend screens were added for those two features. The existing cover/poster upload, discovery, registration, waitlist, approval, announcement, favourite and moderation flows are the active UI.
- Event draft saving and preview-before-publish are not part of the existing Events UI; existing events publish immediately on creation. This was left unchanged to avoid altering the current working workflow.
- If the live database lacks base prerequisites (`profiles`, `communities`, `notifications`, RBAC/audit functions), 0058 will stop with a clear prerequisite error; apply the base migrations first.
