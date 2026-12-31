-- 0051: Repair status visibility and refresh the API schema cache.
--
-- Corrective migration for 0050_status_updates.sql. It does not rewrite the
-- earlier migration. Run it after 0050.
--
-- Fix:
--   * status_can_view() returned false for every viewer of a status with
--     visibility_status = 'EXCEPT_SELECTED'. Exclusions are checked before the
--     CASE, so the CASE branch for that option must allow the remaining
--     eligible members.
--   * Ask PostgREST to reload its schema cache after the status objects are
--     created so the API can discover the new tables and functions at once.

create or replace function public.status_can_view(p_status uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.statuses s
    where s.id = p_status
      and s.expires_at > now()
      and auth.uid() is not null
      and (
        s.user_id = auth.uid()
        or (
          exists (
            select 1 from auth.users u
            where u.id = auth.uid() and u.email_confirmed_at is not null
          )
          and not public.is_account_suspended(auth.uid())
          and not public.hidden_pair(s.user_id, auth.uid())
          and not exists (
            select 1 from public.status_privacy_exclusions e
            where e.status_owner_id = s.user_id
              and e.excluded_user_id = auth.uid()
          )
          and case s.visibility_status
            when 'ALL_ELIGIBLE' then true
            when 'CONNECTIONS' then exists (
              select 1 from public.connection_requests cr
              where cr.status = 'ACCEPTED'
                and (
                  (cr.sender_id = s.user_id and cr.recipient_id = auth.uid())
                  or (cr.sender_id = auth.uid() and cr.recipient_id = s.user_id)
                )
            )
            when 'SELECTED' then exists (
              select 1 from public.status_privacy_allowed_members a
              where a.status_owner_id = s.user_id
                and a.allowed_user_id = auth.uid()
            )
            when 'EXCEPT_SELECTED' then true
            else false
          end
        )
      )
  );
$$;

revoke all on function public.status_can_view(uuid) from public, anon;
grant execute on function public.status_can_view(uuid) to authenticated;

-- Refresh the PostgREST schema cache. This is safe to run at any time.
notify pgrst, 'reload schema';
