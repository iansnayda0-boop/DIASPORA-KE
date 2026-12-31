-- 0049: Messaging interface upgrade.
--
-- Adds favourite and archive controls per conversation member, message
-- reactions, and refreshes the conversation read functions so the client can
-- receive both flags. Existing messaging tables and policies are reused.
--
-- This migration must be applied before the new backend endpoints are used.

-- ----------------------------------------------------- conversation member flags
alter table public.conversation_members
  add column if not exists is_favourite boolean not null default false;

create index if not exists conversation_members_favourite_idx
  on public.conversation_members (user_id, conversation_id)
  where is_favourite;

-- ------------------------------------------------------------ message reactions
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  constraint message_reactions_unique unique (message_id, user_id, emoji),
  constraint message_reactions_emoji_check
    check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🙏'))
);

create index if not exists message_reactions_message_idx
  on public.message_reactions (message_id);
create index if not exists message_reactions_user_idx
  on public.message_reactions (user_id, created_at desc);

-- Realtime DELETE payloads need the full old row.
alter table public.message_reactions replica identity full;

alter table public.message_reactions enable row level security;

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

-- --------------------------------------------------- conversation write helpers
create or replace function public.set_conversation_favourite(
  p_conversation uuid,
  p_favourite boolean
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  update public.conversation_members cm
     set is_favourite = coalesce(p_favourite, false)
   where cm.conversation_id = p_conversation
     and cm.user_id = v_uid;

  if not found then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;

  return coalesce(p_favourite, false);
end;
$$;

create or replace function public.set_conversation_archived(
  p_conversation uuid,
  p_archived boolean
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  update public.conversation_members cm
     set is_archived = coalesce(p_archived, false)
   where cm.conversation_id = p_conversation
     and cm.user_id = v_uid;

  if not found then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;

  return coalesce(p_archived, false);
end;
$$;

-- ------------------------------------------------------------ toggle reaction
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

  if p_emoji is null or p_emoji not in ('👍', '❤️', '😂', '😮', '😢', '🙏') then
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

  select mr.id into v_existing
  from public.message_reactions mr
  where mr.message_id = p_message
    and mr.user_id = v_uid
    and mr.emoji = p_emoji;

  if v_existing is not null then
    delete from public.message_reactions mr where mr.id = v_existing;
  else
    insert into public.message_reactions (message_id, user_id, emoji)
    values (p_message, v_uid, p_emoji)
    on conflict (message_id, user_id, emoji) do nothing;
  end if;

  return query
    select mr.*
    from public.message_reactions mr
    where mr.message_id = p_message
    order by mr.created_at, mr.id;
end;
$$;

-- ------------------------------------------- conversation read functions (v3)
-- Return shapes change (is_favourite), so the old functions are dropped first.
drop function if exists public.list_conversations(integer, integer);
create function public.list_conversations(p_limit integer default 30, p_offset integer default 0)
returns table (
  conversation_id uuid,
  other_user_id uuid,
  full_name text,
  username text,
  avatar_path text,
  country text,
  city text,
  occupation text,
  status public.conversation_status,
  last_message_at timestamptz,
  last_message_preview text,
  unread_count bigint,
  is_archived boolean,
  can_send boolean,
  can_attach boolean,
  created_at timestamptz,
  other_is_verified boolean,
  is_online boolean,
  last_seen_at timestamptz,
  is_favourite boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    c.id,
    peer.user_id,
    p.full_name,
    p.username,
    p.avatar_path,
    p.country_of_residence,
    p.city_of_residence,
    p.occupation,
    c.status,
    c.last_message_at,
    (
      select case
        when m.deleted_at is not null then 'Message removed'
        when m.message_type = 'IMAGE' then coalesce(nullif(left(m.content, 140), ''), 'Image')
        when m.message_type = 'FILE' then coalesce(nullif(left(m.content, 140), ''), 'Attachment')
        else left(m.content, 140)
      end
      from public.messages m
      where m.conversation_id = c.id
      order by m.created_at desc, m.id desc
      limit 1
    ),
    (
      select count(*)
      from public.messages m
      where m.conversation_id = c.id
        and m.sender_id <> auth.uid()
        and m.deleted_at is null
        and (me.last_read_at is null or m.created_at > me.last_read_at)
    ),
    me.is_archived,
    public.conversation_can_send(c.id, auth.uid()),
    public.conversation_can_send(c.id, auth.uid())
      and public.messaging_attachments_enabled(c.id, peer.user_id),
    c.created_at,
    public.is_verified_member(peer.user_id),
    (coalesce(ps.show_online_status, true)
      and p.last_seen_at is not null
      and p.last_seen_at > now() - interval '5 minutes'),
    case when coalesce(ps.show_last_seen, true) then p.last_seen_at else null end,
    me.is_favourite
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id
  join lateral (
    select case when c.pair_low = auth.uid() then c.pair_high else c.pair_low end as user_id
  ) peer on true
  left join public.profiles p on p.user_id = peer.user_id
  left join public.messaging_privacy_settings ps on ps.user_id = peer.user_id
  where me.user_id = auth.uid()
  order by coalesce(c.last_message_at, c.created_at) desc, c.id
  limit least(greatest(coalesce(p_limit, 30), 1), 51)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

drop function if exists public.get_conversation(uuid);
create function public.get_conversation(p_conversation uuid)
returns table (
  conversation_id uuid,
  other_user_id uuid,
  full_name text,
  username text,
  avatar_path text,
  country text,
  city text,
  occupation text,
  status public.conversation_status,
  last_message_at timestamptz,
  last_message_preview text,
  unread_count bigint,
  is_archived boolean,
  can_send boolean,
  can_attach boolean,
  created_at timestamptz,
  other_is_verified boolean,
  is_online boolean,
  last_seen_at timestamptz,
  is_favourite boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation and cm.user_id = auth.uid()
  ) then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;

  return query
  select
    c.id,
    peer.user_id,
    p.full_name,
    p.username,
    p.avatar_path,
    p.country_of_residence,
    p.city_of_residence,
    p.occupation,
    c.status,
    c.last_message_at,
    (
      select case
        when m.deleted_at is not null then 'Message removed'
        when m.message_type = 'IMAGE' then coalesce(nullif(left(m.content, 140), ''), 'Image')
        when m.message_type = 'FILE' then coalesce(nullif(left(m.content, 140), ''), 'Attachment')
        else left(m.content, 140)
      end
      from public.messages m
      where m.conversation_id = c.id
      order by m.created_at desc, m.id desc
      limit 1
    ),
    (
      select count(*)
      from public.messages m
      where m.conversation_id = c.id
        and m.sender_id <> auth.uid()
        and m.deleted_at is null
        and (me.last_read_at is null or m.created_at > me.last_read_at)
    ),
    me.is_archived,
    public.conversation_can_send(c.id, auth.uid()),
    public.conversation_can_send(c.id, auth.uid())
      and public.messaging_attachments_enabled(c.id, peer.user_id),
    c.created_at,
    public.is_verified_member(peer.user_id),
    (coalesce(ps.show_online_status, true)
      and p.last_seen_at is not null
      and p.last_seen_at > now() - interval '5 minutes'),
    case when coalesce(ps.show_last_seen, true) then p.last_seen_at else null end,
    me.is_favourite
  from public.conversations c
  join public.conversation_members me
    on me.conversation_id = c.id and me.user_id = auth.uid()
  join lateral (
    select case when c.pair_low = auth.uid() then c.pair_high else c.pair_low end as user_id
  ) peer on true
  left join public.profiles p on p.user_id = peer.user_id
  left join public.messaging_privacy_settings ps on ps.user_id = peer.user_id
  where c.id = p_conversation;
end;
$$;

-- ------------------------------------------------------------------- realtime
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

-- --------------------------------------------------------------------- grants
revoke all on function public.set_conversation_favourite(uuid, boolean) from public, anon;
revoke all on function public.set_conversation_archived(uuid, boolean) from public, anon;
revoke all on function public.toggle_message_reaction(uuid, text) from public, anon;
revoke all on function public.list_conversations(integer, integer) from public, anon;
revoke all on function public.get_conversation(uuid) from public, anon;

grant execute on function public.set_conversation_favourite(uuid, boolean) to authenticated;
grant execute on function public.set_conversation_archived(uuid, boolean) to authenticated;
grant execute on function public.toggle_message_reaction(uuid, text) to authenticated;
grant execute on function public.list_conversations(integer, integer) to authenticated;
grant execute on function public.get_conversation(uuid) to authenticated;
