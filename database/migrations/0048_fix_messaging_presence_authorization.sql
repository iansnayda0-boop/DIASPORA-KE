create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.current_user_email_confirmed()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, auth, pg_temp
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from auth.users u
      where u.id = auth.uid()
        and u.email_confirmed_at is not null
    );
$$;

revoke all on function private.current_user_email_confirmed() from public, anon;
grant execute on function private.current_user_email_confirmed() to authenticated;

drop policy if exists "messaging realtime: members can publish" on realtime.messages;
create policy "messaging realtime: members can publish"
  on realtime.messages for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.conversations c
      where ('messaging:' || c.id::text) = (select realtime.topic())
        and c.status = 'ACTIVE'
        and (
          c.pair_low = (select auth.uid())
          or c.pair_high = (select auth.uid())
        )
        and not public.hidden_pair(
          (select auth.uid()),
          case
            when c.pair_low = (select auth.uid()) then c.pair_high
            else c.pair_low
          end
        )
        and (
          (
            extension = 'broadcast'
            and public.conversation_can_send(c.id, (select auth.uid()))
          )
          or (
            extension = 'presence'
            and private.current_user_email_confirmed()
            and coalesce(
              (
                select ps.show_online_status
                from public.messaging_privacy_settings ps
                where ps.user_id = (select auth.uid())
              ),
              true
            )
          )
        )
    )
  );
