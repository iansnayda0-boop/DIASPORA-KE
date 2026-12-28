-- Phase 7 RLS verification (manual, NOT run by the agent).
--
-- Preconditions:
--   1. Migration 0030 has been applied.
--   2. Two real verified test users exist in auth.users: USER_A and USER_B.
--
-- How to use:
--   In the Supabase SQL editor, replace USER_A and USER_B with their UUIDs.
--   Run this file once. It seeds two notifications as the table owner, then
--   switches to the authenticated role as USER_A, runs the checks, and rolls
--   everything back at the end. Nothing is left behind.
--
-- The seeded rows use fixed ids so the expected results are explicit.
-- After the block, repeat the "as USER_B" section with the roles swapped to
-- prove the policies work in both directions.

begin;

-- Seed one notification for each user as the owner (bypasses RLS).
insert into public.notifications (id, user_id, category, type, title, body, link_path, dedupe_key)
values
  (
    'aaaaaaaa-0000-4000-8000-000000000001',
    '<USER_A>'::uuid,
    'SYSTEM', 'SYSTEM_ANNOUNCEMENT', 'For A', 'Seeded row for user A', '/dashboard',
    'rls-test:a'
  ),
  (
    'bbbbbbbb-0000-4000-8000-000000000002',
    '<USER_B>'::uuid,
    'SYSTEM', 'SYSTEM_ANNOUNCEMENT', 'For B', 'Seeded row for user B', '/dashboard',
    'rls-test:b'
  )
on conflict (user_id, dedupe_key) do nothing;

-- ------------------------------------------------------------------ as USER_A
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '<USER_A>', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', '<USER_A>', true);

-- PASS: exactly 1 row, and it is the row for A.
select 'A sees own notifications' as check_name, count(*) as row_count,
       bool_and(user_id = '<USER_A>'::uuid) as all_mine
from public.notifications
where deleted_at is null;

-- PASS: 0 rows (B's row is hidden by RLS).
select 'A cannot read B notification' as check_name, count(*) as row_count
from public.notifications
where id = 'bbbbbbbb-0000-4000-8000-000000000002';

-- PASS: 0 rows updated (cannot mark B's notification as read).
update public.notifications
   set read_at = now()
 where id = 'bbbbbbbb-0000-4000-8000-000000000002'
returning id;

-- PASS: 1 row updated (can mark own notification as read).
update public.notifications
   set read_at = now()
 where id = 'aaaaaaaa-0000-4000-8000-000000000001'
returning id;

-- PASS: update is rejected (column grant allows only read_at and deleted_at).
-- Expect an error: "permission denied for table notifications" / column.
-- Run separately if needed:
-- update public.notifications set title = 'tampered'
--  where id = 'aaaaaaaa-0000-4000-8000-000000000001';

-- PASS: insert is rejected (no insert grant/policy).
-- Expect an error: permission denied for table notifications.
-- insert into public.notifications (user_id, category, type, title, body)
-- values ('<USER_A>'::uuid, 'SYSTEM', 'SYSTEM_ANNOUNCEMENT', 'Forged', 'Forged');

-- PASS: hard delete is rejected (no delete grant/policy).
-- Expect an error: permission denied.
-- delete from public.notifications
--  where id = 'aaaaaaaa-0000-4000-8000-000000000001';

-- PASS: exactly 1 row (own preference row inserted under RLS).
insert into public.notification_preferences (user_id)
values ('<USER_A>'::uuid)
on conflict (user_id) do nothing
returning user_id;

-- PASS: 0 rows updated (cannot change B's preferences; no row exists for B yet).
update public.notification_preferences
   set email_enabled = false
 where user_id = '<USER_B>'::uuid
returning user_id;

-- PASS: insert for B is rejected by the with-check policy.
-- Expect an error: new row violates row-level security policy.
-- insert into public.notification_preferences (user_id) values ('<USER_B>'::uuid);

-- PASS: outbox is not readable (permission denied / no rows).
-- select * from public.notification_email_outbox;

-- Clean up: roll back all changes made in this test.
rollback;

-- After rollback, repeat the same block as USER_B with the ids swapped and
-- confirm the same results. Also confirm the service role (backend) can read
-- and insert all three tables.
