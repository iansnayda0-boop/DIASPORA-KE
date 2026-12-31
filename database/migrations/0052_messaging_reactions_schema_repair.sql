-- 0052: Upgrade the original reaction column to the emoji schema expected by
-- the 0049 messaging interface. Migration 0040 already created
-- message_reactions(reaction); the CREATE TABLE IF NOT EXISTS in 0049 did not
-- add its new emoji column on databases where that table already existed.
-- This migration preserves message history and existing reaction values.

alter table public.message_reactions
  add column if not exists emoji text;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'message_reactions'
      and column_name = 'reaction'
  ) then
    update public.message_reactions mr
       set emoji = case mr.reaction
         when 'LIKE' then '👍'
         when 'THUMBS_UP' then '👍'
         when 'LOVE' then '❤️'
         when 'HAHA' then '😂'
         when 'WOW' then '😮'
         when 'SAD' then '😢'
         when 'ANGRY' then '😠'
         else mr.emoji
       end
     where mr.emoji is null;

    -- New emoji writes do not populate the legacy column. Keep its historical
    -- values intact while allowing new rows to use the emoji column alone.
    alter table public.message_reactions
      alter column reaction drop not null,
      alter column reaction drop default;
  end if;
end;
$$;

do $$
begin
  if exists (
    select 1 from public.message_reactions mr where mr.emoji is null
  ) then
    raise exception 'message_reactions.emoji could not be populated for every existing row';
  end if;
end;
$$;

-- LIKE and THUMBS_UP both display as 👍 in the current UI. Retain the earliest
-- matching reaction for a user/message pair so the new emoji uniqueness rule
-- can be installed without duplicate visible reactions.
with ranked as (
  select id,
         row_number() over (
           partition by message_id, user_id, emoji
           order by created_at, id
         ) as reaction_rank
  from public.message_reactions
)
delete from public.message_reactions mr
using ranked r
where mr.id = r.id
  and r.reaction_rank > 1;

alter table public.message_reactions
  alter column emoji set not null;

alter table public.message_reactions
  drop constraint if exists message_reactions_emoji_check;
alter table public.message_reactions
  add constraint message_reactions_emoji_check
  check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🙏', '😠'));

-- 0049 already created a unique constraint when its emoji-shaped table was
-- created. Add the equivalent index only on the older reaction-shaped table.
do $$
declare
  v_has_unique boolean;
begin
  select exists (
    select 1
    from pg_index i
    where i.indrelid = 'public.message_reactions'::regclass
      and i.indisunique
      and i.indnkeyatts = 3
      and (
        select array_agg(a.attname::text order by k.ordinality)
        from unnest(i.indkey::smallint[]) with ordinality as k(attnum, ordinality)
        join pg_attribute a
          on a.attrelid = i.indrelid and a.attnum = k.attnum
        where k.ordinality <= i.indnkeyatts
      ) = array['message_id', 'user_id', 'emoji']::text[]
  ) into v_has_unique;

  if not v_has_unique then
    execute 'create unique index if not exists message_reactions_message_user_emoji_uidx
      on public.message_reactions (message_id, user_id, emoji)';
  end if;
end;
$$;

alter table public.message_reactions enable row level security;
alter table public.message_reactions replica identity full;

drop policy if exists "message_reactions: participants can read" on public.message_reactions;
create policy "message_reactions: participants can read"
  on public.message_reactions for select to authenticated
  using (
    exists (
      select 1
      from public.messages m
      join public.conversation_members cm on cm.conversation_id = m.conversation_id
      where m.id = message_reactions.message_id
        and m.deleted_at is null
        and cm.user_id = (select auth.uid())
    )
  );

revoke all on table public.message_reactions from public, anon, authenticated;
grant select on public.message_reactions to authenticated;

create or replace function public.toggle_message_reaction(
  p_message uuid,
  p_emoji text
)
returns setof public.message_reactions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_message public.messages;
  v_existing uuid;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if p_emoji is null or p_emoji not in ('👍', '❤️', '😂', '😮', '😢', '🙏', '😠') then
    raise exception using errcode = 'P0001', message = 'INVALID_REACTION';
  end if;

  select * into v_message from public.messages m where m.id = p_message;
  if not found then
    raise exception using errcode = 'P0001', message = 'MESSAGE_NOT_FOUND';
  end if;
  if v_message.deleted_at is not null then
    raise exception using errcode = 'P0001', message = 'MESSAGE_DELETED';
  end if;
  if not exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = v_message.conversation_id
      and cm.user_id = v_uid
  ) then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;

  -- Serialize toggles by user/message to make the check-and-write atomic.
  perform pg_advisory_xact_lock(hashtextextended(p_message::text || ':' || v_uid::text, 0));

  select mr.id into v_existing
  from public.message_reactions mr
  where mr.message_id = p_message
    and mr.user_id = v_uid
    and mr.emoji = p_emoji;

  if v_existing is not null then
    delete from public.message_reactions mr where mr.id = v_existing;
  else
    insert into public.message_reactions (message_id, user_id, emoji)
    values (p_message, v_uid, p_emoji);
  end if;

  return query
    select mr.*
    from public.message_reactions mr
    where mr.message_id = p_message
    order by mr.created_at, mr.id;
end;
$$;

-- Preserve compatibility for existing callers of the 0040 reaction RPC.
create or replace function public.react_to_message(p_message uuid, p_reaction text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_emoji text;
  v_was_active boolean;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  v_emoji := case p_reaction
    when 'LIKE' then '👍'
    when 'THUMBS_UP' then '👍'
    when 'LOVE' then '❤️'
    when 'HAHA' then '😂'
    when 'WOW' then '😮'
    when 'SAD' then '😢'
    when 'ANGRY' then '😠'
    else null
  end;
  if v_emoji is null then
    raise exception using errcode = '22023', message = 'INVALID_REACTION';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_message::text || ':' || v_uid::text, 0));
  select exists (
    select 1 from public.message_reactions mr
    where mr.message_id = p_message
      and mr.user_id = v_uid
      and mr.emoji = v_emoji
  ) into v_was_active;

  perform public.toggle_message_reaction(p_message, v_emoji);
  return jsonb_build_object('active', not v_was_active, 'reaction', p_reaction);
end;
$$;

revoke all on function public.toggle_message_reaction(uuid, text) from public, anon;
grant execute on function public.toggle_message_reaction(uuid, text) to authenticated;
revoke all on function public.react_to_message(uuid, text) from public, anon;
grant execute on function public.react_to_message(uuid, text) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_reactions'
  ) then
    execute 'alter publication supabase_realtime add table public.message_reactions';
  end if;
end;
$$;

notify pgrst, 'reload schema';
