-- 0033: evaluate auth.uid() once per statement for notification RLS policies.
--
-- Keeps the existing ownership checks unchanged while avoiding repeated
-- auth.uid() evaluation for each row in larger notification queries.

drop policy if exists "notifications: read own" on public.notifications;
create policy "notifications: read own"
  on public.notifications for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "notifications: update own" on public.notifications;
create policy "notifications: update own"
  on public.notifications for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "notification preferences: read own" on public.notification_preferences;
create policy "notification preferences: read own"
  on public.notification_preferences for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "notification preferences: insert own" on public.notification_preferences;
create policy "notification preferences: insert own"
  on public.notification_preferences for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "notification preferences: update own" on public.notification_preferences;
create policy "notification preferences: update own"
  on public.notification_preferences for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
