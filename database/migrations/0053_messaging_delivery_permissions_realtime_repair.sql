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
