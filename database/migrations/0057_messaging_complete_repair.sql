-- 0057: Complete messaging infrastructure repair (consolidated, repeatable).
--
-- Purpose
--   Restores every messaging table column, reaction schema change, RLS policy,
--   RPC signature, grant, realtime publication entry and schema-cache reload
--   required by the Diaspora KE messaging backend and frontend.
--
-- Why this migration exists
--   The live project reported PGRST202 (unresolved RPC) and missing
--   message_reactions.emoji (PGRST204/42703). Those symptoms match a database
--   where migrations 0049, 0052, 0053 and 0054 were not applied. This file
--   consolidates those repairs so it can be run on its own, and it is safe to
--   run again when some or all of them are already applied.
--
-- Prerequisites
--   Base messaging schema and RPCs from migrations 0019, 0022, 0034, 0035,
--   0040, 0047 and 0048 must exist. The verification block at the end raises a
--   clear error if any prerequisite object is missing.
--
-- Safety
--   * No table or historical row is dropped.
--   * Existing conversations, messages, users and attachments are preserved.
--   * Existing 0040 reaction rows are backfilled from reaction -> emoji.
--   * Duplicate visible reactions for the same user/message/emoji are removed
--     only when they violate the new uniqueness rule.
--   * RLS stays enabled on every messaging table.
--
-- Sections below are consolidated from migrations 0049, 0052, 0053 and 0054.
-- If those migrations are already applied, re-running these definitions is a
-- no-op apart from refreshing functions, policies and grants.

-- ------------------------------------------------------------ schema guards
-- Defensive guards for partially applied databases.
alter table public.conversation_members
  add column if not exists is_archived boolean not null default false,
  add column if not exists is_favourite boolean not null default false,
  add column if not exists is_muted boolean not null default false,
  add column if not exists is_pinned boolean not null default false,
  add column if not exists is_group_admin boolean not null default false,
  add column if not exists last_read_at timestamptz;

alter table public.messages
  add column if not exists client_message_id uuid,
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid,
  add column if not exists edited_at timestamptz,
  add column if not exists reply_to_message_id uuid;

create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at desc, id desc);

create index if not exists conversation_members_user_idx
  on public.conversation_members (user_id, conversation_id);


-- ============================ consolidated 0049 ============================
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


-- ============================ consolidated 0052 ============================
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


-- ============================ consolidated 0053 ============================
-- 0053: Messaging delivery permissions, privacy preferences, idempotent sends,
-- and realtime publication repair.
--
-- Requires migrations up to 0049 (and 0052 for the reaction emoji schema).
-- This migration is safe to run more than once. It keeps existing messages,
-- conversations, blocks, and privacy settings.

-- ------------------------------------------------------------ member flags
alter table public.conversation_members
  add column if not exists is_favourite boolean not null default false;

-- ------------------------------------------------- restore privacy controls
-- 0045 forced every account to accept all messages and replaced the recipient
-- privacy choice. The settings page still offers the choice, so the forced
-- triggers are removed here. Existing rows already hold ALL_ELIGIBLE.
drop trigger if exists force_all_members_private_messages_profile on public.profiles;
drop trigger if exists force_all_members_private_messages_setting on public.messaging_privacy_settings;
drop function if exists public.force_all_members_private_messages_profile();
drop function if exists public.force_all_members_private_messages_setting();

alter table public.messaging_privacy_settings
  alter column who_can_message set default 'ALL_ELIGIBLE';

-- -------------------------------------------------- send permission reason
-- Returns null when the signed-in member may send in this conversation.
-- Otherwise returns a stable code that the backend and frontend can show
-- without exposing the other member's private settings.
create or replace function public.conversation_send_block_reason(
  p_conversation uuid,
  p_user uuid
)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_conversation public.conversations;
  v_peer uuid;
  v_privacy text;
  v_connected boolean;
begin
  if v_uid is null or p_user is null or p_user <> v_uid then
    return 'NOT_AUTHENTICATED';
  end if;

  if not exists (
    select 1 from auth.users u
    where u.id = p_user and u.email_confirmed_at is not null
  ) then
    return 'EMAIL_NOT_VERIFIED';
  end if;

  if public.is_messaging_restricted(p_user) then
    return 'MESSAGING_RESTRICTED';
  end if;

  select * into v_conversation
  from public.conversations c
  where c.id = p_conversation;

  if not found then
    return 'CONVERSATION_NOT_FOUND';
  end if;

  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation
      and cm.user_id = p_user
  ) then
    return 'NOT_A_PARTICIPANT';
  end if;

  if v_conversation.status <> 'ACTIVE' then
    return 'CONVERSATION_NOT_ACTIVE';
  end if;

  if v_conversation.conversation_type = 'GROUP' then
    return null;
  end if;

  v_peer := case
    when v_conversation.pair_low = p_user then v_conversation.pair_high
    else v_conversation.pair_low
  end;

  if v_peer is null or not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation
      and cm.user_id = v_peer
  ) then
    return 'RECIPIENT_UNAVAILABLE';
  end if;

  if public.hidden_pair(p_user, v_peer) then
    return 'BLOCKED';
  end if;

  if public.is_account_suspended(v_peer) then
    return 'RECIPIENT_UNAVAILABLE';
  end if;

  select coalesce(ps.who_can_message, 'ALL_ELIGIBLE')
    into v_privacy
  from (select 1) seed
  left join public.messaging_privacy_settings ps on ps.user_id = v_peer;

  if v_privacy = 'NOBODY' then
    return 'RECIPIENT_PRIVACY';
  end if;

  if v_privacy = 'VERIFIED_ONLY'
     and not public.is_verified_member(p_user) then
    return 'RECIPIENT_PRIVACY';
  end if;

  if v_privacy = 'CONNECTIONS_ONLY' then
    select exists (
      select 1 from public.connection_requests r
      where r.status = 'ACCEPTED'
        and r.pair_low = least(p_user, v_peer)
        and r.pair_high = greatest(p_user, v_peer)
    ) into v_connected;
    if not v_connected then
      return 'RECIPIENT_PRIVACY';
    end if;
  end if;

  return null;
end;
$$;

create or replace function public.conversation_can_send(
  p_conversation uuid,
  p_user uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.conversation_send_block_reason(p_conversation, p_user) is null;
$$;

revoke all on function public.conversation_send_block_reason(uuid, uuid) from public, anon;
revoke all on function public.conversation_can_send(uuid, uuid) from public, anon;
grant execute on function public.conversation_send_block_reason(uuid, uuid) to authenticated;
grant execute on function public.conversation_can_send(uuid, uuid) to authenticated;

-- --------------------------------------------------- start conversation
create or replace function public.start_conversation(p_recipient uuid)
returns public.conversations
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_conversation public.conversations;
  v_privacy text;
  v_connected boolean;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = v_uid and u.email_confirmed_at is not null
  ) then
    raise exception using errcode = 'P0001', message = 'EMAIL_NOT_VERIFIED';
  end if;
  if p_recipient is null or p_recipient = v_uid then
    raise exception using errcode = 'P0001', message = 'CANNOT_MESSAGE_SELF';
  end if;
  if public.is_messaging_restricted(v_uid) then
    raise exception using errcode = '42501', message = 'MESSAGING_RESTRICTED';
  end if;
  if public.hidden_pair(v_uid, p_recipient) then
    raise exception using errcode = '42501', message = 'BLOCKED';
  end if;

  if not exists (select 1 from public.profiles p where p.user_id = p_recipient) then
    raise exception using errcode = 'P0001', message = 'USER_NOT_FOUND';
  end if;
  if public.is_account_suspended(p_recipient) then
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
  end if;

  v_low := least(v_uid, p_recipient);
  v_high := greatest(v_uid, p_recipient);

  select * into v_conversation
  from public.conversations c
  where c.pair_low = v_low and c.pair_high = v_high;

  if found then
    return v_conversation;
  end if;

  select coalesce(ps.who_can_message, 'ALL_ELIGIBLE')
    into v_privacy
  from (select 1) seed
  left join public.messaging_privacy_settings ps on ps.user_id = p_recipient;

  if v_privacy = 'NOBODY' then
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
  end if;
  if v_privacy = 'VERIFIED_ONLY' and not public.is_verified_member(v_uid) then
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
  end if;
  if v_privacy = 'CONNECTIONS_ONLY' then
    select exists (
      select 1 from public.connection_requests r
      where r.status = 'ACCEPTED'
        and r.pair_low = v_low
        and r.pair_high = v_high
    ) into v_connected;
    if not v_connected then
      raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
    end if;
  end if;

  begin
    insert into public.conversations (pair_low, pair_high, created_by)
    values (v_low, v_high, v_uid)
    returning * into v_conversation;

    insert into public.conversation_members (conversation_id, user_id)
    values (v_conversation.id, v_low), (v_conversation.id, v_high);
  exception
    when unique_violation then
      select * into v_conversation
      from public.conversations c
      where c.pair_low = v_low and c.pair_high = v_high;
      if not found then
        raise;
      end if;
  end;

  return v_conversation;
end;
$$;

-- ------------------------------------------------ idempotent message sends
alter table public.messages
  add column if not exists client_message_id uuid;

create unique index if not exists messages_sender_client_id_uidx
  on public.messages (sender_id, client_message_id)
  where client_message_id is not null;

drop function if exists public.send_message(uuid, text);
drop function if exists public.send_message(uuid, text, uuid);

create function public.send_message(
  p_conversation uuid,
  p_content text,
  p_reply_to uuid default null,
  p_client_message_id uuid default null
)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_message public.messages;
  v_reason text;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  v_reason := public.conversation_send_block_reason(p_conversation, v_uid);
  if v_reason is not null then
    if v_reason = 'NOT_AUTHENTICATED' then
      raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
    elsif v_reason = 'EMAIL_NOT_VERIFIED' then
      raise exception using errcode = '42501', message = 'EMAIL_NOT_VERIFIED';
    elsif v_reason = 'MESSAGING_RESTRICTED' then
      raise exception using errcode = '42501', message = 'MESSAGING_RESTRICTED';
    elsif v_reason = 'CONVERSATION_NOT_FOUND' then
      raise exception using errcode = 'P0001', message = 'CONVERSATION_NOT_FOUND';
    elsif v_reason = 'NOT_A_PARTICIPANT' then
      raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
    elsif v_reason = 'CONVERSATION_NOT_ACTIVE' then
      raise exception using errcode = 'P0001', message = 'CONVERSATION_CLOSED';
    elsif v_reason = 'BLOCKED' then
      raise exception using errcode = '42501', message = 'BLOCKED';
    elsif v_reason = 'RECIPIENT_PRIVACY' then
      raise exception using errcode = '42501', message = 'RECIPIENT_PRIVACY';
    else
      raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
    end if;
  end if;

  if p_client_message_id is not null then
    select * into v_message
    from public.messages m
    where m.sender_id = v_uid
      and m.client_message_id = p_client_message_id;
    if found then
      if v_message.conversation_id <> p_conversation then
        raise exception using errcode = 'P0001', message = 'DUPLICATE_CLIENT_MESSAGE_ID';
      end if;
      return v_message;
    end if;
  end if;

  if p_content is null or char_length(btrim(p_content)) = 0 then
    raise exception using errcode = 'P0001', message = 'EMPTY_MESSAGE';
  end if;
  if char_length(p_content) > 4000 then
    raise exception using errcode = 'P0001', message = 'MESSAGE_TOO_LONG';
  end if;
  if p_reply_to is not null and not exists (
    select 1 from public.messages m
    where m.id = p_reply_to and m.conversation_id = p_conversation
  ) then
    raise exception using errcode = 'P0001', message = 'INVALID_REPLY_TARGET';
  end if;

  begin
    insert into public.messages (
      conversation_id, sender_id, content, message_type, reply_to_message_id, client_message_id
    )
    values (
      p_conversation, v_uid, btrim(p_content), 'TEXT', p_reply_to, p_client_message_id
    )
    returning * into v_message;
  exception
    when unique_violation then
      select * into v_message
      from public.messages m
      where m.sender_id = v_uid
        and m.client_message_id = p_client_message_id;
      if not found then
        raise;
      end if;
      if v_message.conversation_id <> p_conversation then
        raise exception using errcode = 'P0001', message = 'DUPLICATE_CLIENT_MESSAGE_ID';
      end if;
      return v_message;
  end;

  update public.conversations c
  set last_message_at = v_message.created_at,
      updated_at = v_message.created_at
  where c.id = p_conversation;

  return v_message;
end;
$$;

revoke all on function public.send_message(uuid, text, uuid, uuid) from public, anon;
grant execute on function public.send_message(uuid, text, uuid, uuid) to authenticated;

drop function if exists public.send_message_attachment(uuid, text, text, text, bigint, text, uuid);

create function public.send_message_attachment(
  p_conversation uuid,
  p_storage_path text,
  p_original_filename text,
  p_mime_type text,
  p_file_size bigint,
  p_caption text default null,
  p_reply_to uuid default null,
  p_client_message_id uuid default null
)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_message public.messages;
  v_message_type public.message_type;
  v_filename text := btrim(coalesce(p_original_filename, ''));
  v_is_group boolean;
  v_peer uuid;
  v_reason text;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  v_reason := public.conversation_send_block_reason(p_conversation, v_uid);
  if v_reason is not null then
    if v_reason = 'EMAIL_NOT_VERIFIED' then
      raise exception using errcode = '42501', message = 'EMAIL_NOT_VERIFIED';
    elsif v_reason = 'MESSAGING_RESTRICTED' then
      raise exception using errcode = '42501', message = 'MESSAGING_RESTRICTED';
    elsif v_reason = 'CONVERSATION_NOT_FOUND' then
      raise exception using errcode = 'P0001', message = 'CONVERSATION_NOT_FOUND';
    elsif v_reason = 'NOT_A_PARTICIPANT' then
      raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
    elsif v_reason = 'CONVERSATION_NOT_ACTIVE' then
      raise exception using errcode = 'P0001', message = 'CONVERSATION_CLOSED';
    elsif v_reason = 'BLOCKED' then
      raise exception using errcode = '42501', message = 'BLOCKED';
    elsif v_reason = 'RECIPIENT_PRIVACY' then
      raise exception using errcode = '42501', message = 'RECIPIENT_PRIVACY';
    elsif v_reason = 'NOT_AUTHENTICATED' then
      raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
    else
      raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
    end if;
  end if;

  if p_client_message_id is not null then
    select * into v_message
    from public.messages m
    where m.sender_id = v_uid
      and m.client_message_id = p_client_message_id;
    if found then
      if v_message.conversation_id <> p_conversation then
        raise exception using errcode = 'P0001', message = 'DUPLICATE_CLIENT_MESSAGE_ID';
      end if;
      return v_message;
    end if;
  end if;

  select c.conversation_type = 'GROUP' into v_is_group
  from public.conversations c where c.id = p_conversation;

  if not coalesce(v_is_group, false) then
    select case when c.pair_low = v_uid then c.pair_high else c.pair_low end into v_peer
    from public.conversations c where c.id = p_conversation;
    if v_peer is null or not public.messaging_attachments_enabled(p_conversation, v_peer) then
      raise exception using errcode = 'P0001', message = 'ATTACHMENTS_NOT_ALLOWED';
    end if;
  end if;

  if p_storage_path is null
     or p_storage_path !~ ('^' || p_conversation::text || '/' || v_uid::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     or v_filename = ''
     or char_length(v_filename) > 255
     or p_file_size < 1
     or p_file_size > 10485760
     or p_mime_type not in (
       'image/jpeg', 'image/png', 'image/webp', 'image/gif',
       'application/pdf', 'text/plain', 'application/msword',
       'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
       'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
     ) then
    raise exception using errcode = 'P0001', message = 'INVALID_ATTACHMENT';
  end if;
  if p_caption is not null and char_length(btrim(p_caption)) > 500 then
    raise exception using errcode = 'P0001', message = 'MESSAGE_TOO_LONG';
  end if;
  if p_reply_to is not null and not exists (
    select 1 from public.messages m
    where m.id = p_reply_to and m.conversation_id = p_conversation
  ) then
    raise exception using errcode = 'P0001', message = 'INVALID_REPLY_TARGET';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'message-attachments'
      and o.name = p_storage_path
      and coalesce(o.owner::text, o.owner_id) = v_uid::text
  ) then
    raise exception using errcode = 'P0001', message = 'INVALID_ATTACHMENT';
  end if;

  v_message_type := case when p_mime_type like 'image/%' then 'IMAGE'::public.message_type else 'FILE'::public.message_type end;

  begin
    insert into public.messages (
      conversation_id, sender_id, content, message_type, reply_to_message_id, client_message_id
    ) values (
      p_conversation, v_uid, btrim(coalesce(p_caption, '')), v_message_type, p_reply_to, p_client_message_id
    ) returning * into v_message;
  exception
    when unique_violation then
      select * into v_message
      from public.messages m
      where m.sender_id = v_uid
        and m.client_message_id = p_client_message_id;
      if not found then
        raise;
      end if;
      if v_message.conversation_id <> p_conversation then
        raise exception using errcode = 'P0001', message = 'DUPLICATE_CLIENT_MESSAGE_ID';
      end if;
      return v_message;
  end;

  insert into public.message_attachments (
    message_id, uploaded_by, storage_path, original_filename, mime_type, file_size
  ) values (
    v_message.id, v_uid, p_storage_path, v_filename, p_mime_type, p_file_size
  );

  update public.conversations c
  set last_message_at = v_message.created_at,
      updated_at = v_message.created_at
  where c.id = p_conversation;

  return v_message;
end;
$$;

revoke all on function public.send_message_attachment(uuid, text, text, text, bigint, text, uuid, uuid) from public, anon;
grant execute on function public.send_message_attachment(uuid, text, text, text, bigint, text, uuid, uuid) to authenticated;

-- ------------------------------------------- conversation read functions v4
-- Same shape as 0049 plus send_blocked_reason.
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
  is_favourite boolean,
  send_blocked_reason text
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
    me.is_favourite,
    public.conversation_send_block_reason(c.id, auth.uid())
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
  is_favourite boolean,
  send_blocked_reason text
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
    me.is_favourite,
    public.conversation_send_block_reason(c.id, auth.uid())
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

revoke all on function public.list_conversations(integer, integer) from public, anon;
revoke all on function public.get_conversation(uuid) from public, anon;
grant execute on function public.list_conversations(integer, integer) to authenticated;
grant execute on function public.get_conversation(uuid) to authenticated;

-- --------------------------------------------------------- realtime tables
do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['messages', 'message_reads', 'message_reactions'] loop
      if to_regclass('public.' || v_table) is not null
         and not exists (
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


-- ============================ consolidated 0054 ============================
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
-- ============================================================================
-- 0057 repair footer: message reactions RPC, RLS reassertion, grants,
-- realtime publication and schema-cache reload.
-- ============================================================================

-- ------------------------------------------------ reaction retrieval RPC
-- The backend loads reactions for a page of messages in one round trip. This
-- function returns only rows from conversations the caller belongs to and
-- never exposes reactions for deleted messages.
drop function if exists public.get_message_reactions(uuid[]);

create function public.get_message_reactions(p_message_ids uuid[])
returns table (
  id uuid,
  message_id uuid,
  user_id uuid,
  emoji text,
  created_at timestamptz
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

  return query
  select mr.id, mr.message_id, mr.user_id, mr.emoji, mr.created_at
  from public.message_reactions mr
  join public.messages m on m.id = mr.message_id
  join public.conversation_members cm
    on cm.conversation_id = m.conversation_id
   and cm.user_id = auth.uid()
  where mr.message_id = any(coalesce(p_message_ids, array[]::uuid[]))
    and m.deleted_at is null
    and mr.emoji is not null
  order by mr.created_at, mr.id;
end;
$$;

-- ------------------------------------------- atomic add/remove helper RPC
-- Explicit add and remove wrappers are provided for callers that do not want
-- toggle semantics. Both validate conversation membership server-side.
drop function if exists public.add_message_reaction(uuid, text);
drop function if exists public.remove_message_reaction(uuid, text);

create function public.add_message_reaction(p_message uuid, p_emoji text)
returns setof public.message_reactions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_message public.messages;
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
    select 1 from public.conversation_members cm
    where cm.conversation_id = v_message.conversation_id
      and cm.user_id = v_uid
  ) then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;

  insert into public.message_reactions (message_id, user_id, emoji)
  values (p_message, v_uid, p_emoji)
  on conflict do nothing;

  return query
  select mr.*
  from public.message_reactions mr
  where mr.message_id = p_message
  order by mr.created_at, mr.id;
end;
$$;

create function public.remove_message_reaction(p_message uuid, p_emoji text)
returns setof public.message_reactions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_message public.messages;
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
  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = v_message.conversation_id
      and cm.user_id = v_uid
  ) then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;

  delete from public.message_reactions mr
  where mr.message_id = p_message
    and mr.user_id = v_uid
    and mr.emoji = p_emoji;

  return query
  select mr.*
  from public.message_reactions mr
  where mr.message_id = p_message
  order by mr.created_at, mr.id;
end;
$$;

-- ---------------------------------------------------- RLS: enable and assert
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_reads enable row level security;
alter table public.message_attachments enable row level security;
alter table public.messaging_privacy_settings enable row level security;
alter table public.message_reactions enable row level security;

-- Conversations: only members can read them. Qualify the outer table so the
-- subquery checks the conversation row, not conversation_members.
drop policy if exists "conversations: read as member" on public.conversations;
create policy "conversations: read as member"
  on public.conversations for select
  to authenticated
  using (
    exists (
      select 1
      from public.conversation_members cm
      where cm.conversation_id = conversations.id
        and cm.user_id = (select auth.uid())
    )
  );

-- Members can read only their own membership row.
drop policy if exists "conversation members: read own row" on public.conversation_members;
create policy "conversation members: read own row"
  on public.conversation_members for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Messages: only members of the conversation can read them.
drop policy if exists "messages: read as member" on public.messages;
create policy "messages: read as member"
  on public.messages for select
  to authenticated
  using (
    exists (
      select 1
      from public.conversation_members cm
      where cm.conversation_id = messages.conversation_id
        and cm.user_id = (select auth.uid())
    )
  );

-- Read receipts: readers see their own; senders see receipts only when the
-- reader has enabled read receipts.
drop policy if exists "message_reads: participants can read" on public.message_reads;
create policy "message_reads: participants can read"
  on public.message_reads for select
  to authenticated
  using (
    message_reads.user_id = (select auth.uid())
    or (
      exists (
        select 1
        from public.messages m
        where m.id = message_reads.message_id
          and m.sender_id = (select auth.uid())
      )
      and public.messaging_read_receipt_visible(message_reads.message_id, message_reads.user_id)
    )
  );

-- Attachments: only participants of the message's conversation can read them.
drop policy if exists "message_attachments: participants can read" on public.message_attachments;
create policy "message_attachments: participants can read"
  on public.message_attachments for select
  to authenticated
  using (
    exists (
      select 1 from public.messages m
      join public.conversation_members cm on cm.conversation_id = m.conversation_id
      where m.id = message_attachments.message_id
        and m.deleted_at is null
        and cm.user_id = (select auth.uid())
    )
  );

-- Privacy settings: own row only.
drop policy if exists "messaging_privacy_settings: read own" on public.messaging_privacy_settings;
create policy "messaging_privacy_settings: read own"
  on public.messaging_privacy_settings for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "messaging_privacy_settings: update own" on public.messaging_privacy_settings;
create policy "messaging_privacy_settings: update own"
  on public.messaging_privacy_settings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "messaging_privacy_settings: insert own" on public.messaging_privacy_settings;
create policy "messaging_privacy_settings: insert own"
  on public.messaging_privacy_settings for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Reactions: only participants of the message's conversation can read them,
-- and only for messages that are not deleted. Writes go through RPCs above.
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

-- -------------------------------------------------------------- table grants
revoke all on table public.conversations from public, anon;
revoke all on table public.conversation_members from public, anon;
revoke all on table public.messages from public, anon;
revoke all on table public.message_reads from public, anon;
revoke all on table public.message_attachments from public, anon;
revoke all on table public.messaging_privacy_settings from public, anon;
revoke all on table public.message_reactions from public, anon, authenticated;

grant select on table public.conversations to authenticated;
grant select on table public.conversation_members to authenticated;
grant select on table public.messages to authenticated;
grant select on table public.message_reads to authenticated;
grant select on table public.message_attachments to authenticated;
grant select, insert, update on table public.messaging_privacy_settings to authenticated;
grant select on table public.message_reactions to authenticated;

-- ----------------------------------------------------------- function grants
do $$
declare
  v_signature text;
  v_signatures text[] := array[
    'public.conversation_send_block_reason(uuid, uuid)',
    'public.conversation_can_send(uuid, uuid)',
    'public.start_conversation(uuid)',
    'public.send_message(uuid, text, uuid, uuid)',
    'public.send_message_attachment(uuid, text, text, text, bigint, text, uuid, uuid)',
    'public.edit_message(uuid, text)',
    'public.delete_own_message(uuid)',
    'public.mark_conversation_read(uuid)',
    'public.mark_message_read(uuid)',
    'public.list_messages(uuid, timestamptz, uuid, integer)',
    'public.get_message_reads(uuid)',
    'public.list_conversations(integer, integer)',
    'public.get_conversation(uuid)',
    'public.get_messaging_privacy(uuid)',
    'public.update_messaging_privacy(text, boolean, boolean, boolean, boolean, boolean)',
    'public.update_presence()',
    'public.get_unread_message_count()',
    'public.discover_verified_members(text, text, text, text, integer, integer)',
    'public.set_conversation_favourite(uuid, boolean)',
    'public.set_conversation_archived(uuid, boolean)',
    'public.toggle_message_reaction(uuid, text)',
    'public.add_message_reaction(uuid, text)',
    'public.remove_message_reaction(uuid, text)',
    'public.get_message_reactions(uuid[])',
    'public.react_to_message(uuid, text)',
    'public.messaging_read_receipt_visible(uuid, uuid)',
    'public.messaging_attachments_enabled(uuid, uuid)'
  ];
begin
  foreach v_signature in array v_signatures loop
    if to_regprocedure(v_signature) is null then
      raise exception
        '0057 prerequisite missing: required function % does not exist. Apply the earlier messaging migrations (0019-0048) first.',
        v_signature;
    end if;
    execute format('revoke all on function %s from public, anon', v_signature);
    execute format('grant execute on function %s to authenticated', v_signature);
  end loop;
end;
$$;

-- ----------------------------------------------------- realtime publication
do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array[
      'messages', 'message_reads', 'message_reactions',
      'conversations', 'conversation_members'
    ] loop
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

-- Ensure DELETE realtime events carry the old row for message_reactions and
-- message_reads.
alter table public.message_reactions replica identity full;
alter table public.message_reads replica identity full;

-- ------------------------------------------------ final verification checks
do $$
declare
  v_missing text := '';
  v_required text[] := array[
    'list_conversations(integer,integer)',
    'get_conversation(uuid)',
    'start_conversation(uuid)',
    'send_message(uuid,text,uuid,uuid)',
    'send_message_attachment(uuid,text,text,text,bigint,text,uuid,uuid)',
    'list_messages(uuid,timestamptz,uuid,integer)',
    'mark_conversation_read(uuid)',
    'mark_message_read(uuid)',
    'edit_message(uuid,text)',
    'delete_own_message(uuid)',
    'get_message_reads(uuid)',
    'toggle_message_reaction(uuid,text)',
    'get_message_reactions(uuid[])',
    'add_message_reaction(uuid,text)',
    'remove_message_reaction(uuid,text)',
    'set_conversation_favourite(uuid,boolean)',
    'set_conversation_archived(uuid,boolean)',
    'get_unread_message_count()',
    'get_messaging_privacy(uuid)',
    'update_messaging_privacy(text,boolean,boolean,boolean,boolean,boolean)',
    'update_presence()',
    'discover_verified_members(text,text,text,text,integer,integer)'
  ];
  v_name text;
begin
  foreach v_name in array v_required loop
    if to_regprocedure('public.' || v_name) is null then
      v_missing := v_missing || v_name || ', ';
    end if;
  end loop;
  if v_missing <> '' then
    raise exception '0057 verification failed: missing functions: %', v_missing;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'message_reactions'
      and column_name = 'emoji'
      and is_nullable = 'YES'
  ) then
    raise exception '0057 verification failed: message_reactions.emoji is nullable';
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_reactions'
  ) then
    raise exception '0057 verification failed: message_reactions is not in supabase_realtime';
  end if;
end;
$$;

notify pgrst, 'reload schema';

-- Verification queries for manual review after applying in the Supabase SQL
-- Editor (run these separately if you want to inspect the result rows):
--
-- select p.proname, pg_get_function_identity_arguments(p.oid) as args,
--        has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.proname in (
--   'list_conversations','get_conversation','start_conversation','send_message',
--   'send_message_attachment','list_messages','mark_conversation_read',
--   'mark_message_read','edit_message','delete_own_message','get_message_reads',
--   'toggle_message_reaction','get_message_reactions','add_message_reaction',
--   'remove_message_reaction','set_conversation_favourite',
--   'set_conversation_archived','get_unread_message_count','get_messaging_privacy',
--   'update_messaging_privacy','update_presence','discover_verified_members'
-- ) order by p.proname, args;
--
-- select column_name, data_type, is_nullable from information_schema.columns
-- where table_schema = 'public' and table_name = 'message_reactions'
-- order by ordinal_position;
--
-- select tablename from pg_publication_tables
-- where pubname = 'supabase_realtime' and schemaname = 'public'
-- order by tablename;
