-- 0054: Navigation badge unread counts and realtime support.
--
-- Non-destructive. Reuses the existing notifications, messages,
-- conversation_members and notification RLS policies. No table or row is
-- dropped or recreated.
--
-- 1. get_unread_message_count() now ignores archived and muted conversations,
--    in line with the existing messaging notification rules. It still counts
--    only messages from other members that the signed-in member has not read.
-- 2. Ensures the notification and messaging tables used by the header badge
--    hook are part of the Supabase Realtime publication (guarded).

create or replace function public.get_unread_message_count()
returns bigint
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_count bigint;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select count(*) into v_count
  from public.messages m
  join public.conversation_members cm on cm.conversation_id = m.conversation_id
  where cm.user_id = v_uid
    and m.sender_id <> v_uid
    and m.deleted_at is null
    and (cm.last_read_at is null or m.created_at > cm.last_read_at)
    and coalesce(cm.is_archived, false) = false
    and coalesce(cm.is_muted, false) = false;

  return v_count;
end;
$$;

revoke all on function public.get_unread_message_count() from public, anon;
grant execute on function public.get_unread_message_count() to authenticated;

do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['notifications', 'messages', 'message_reads', 'conversation_members'] loop
      if exists (
        select 1 from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = v_table and c.relkind = 'r'
      ) and not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute 'alter publication supabase_realtime add table public.' || v_table;
      end if;
    end loop;
  end if;
end;
$$;

notify pgrst, 'reload schema';
