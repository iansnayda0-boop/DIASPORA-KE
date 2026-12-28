-- 0022: Messaging functions (Phase 6, Stage 6.3).
--
-- Every function reads auth.uid(). A client never supplies its own identity,
-- and the tables have no insert, update or delete policy: these functions are
-- the only write path.
--
-- Blocking, account suspension and messaging restrictions are checked here,
-- not only in Express, so a direct RPC call cannot bypass them.

create or replace function public.conversation_can_send(p_conversation uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.conversations c
    join public.conversation_members cm
      on cm.conversation_id = c.id and cm.user_id = p_user
    where c.id = p_conversation
      and c.status = 'ACTIVE'
      and not public.hidden_pair(p_user, case when c.pair_low = p_user then c.pair_high else c.pair_low end)
      and not public.is_messaging_restricted(p_user)
  );
$$;

-- ------------------------------------------------------- start conversation

create or replace function public.start_conversation(p_recipient uuid)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles;
  v_low uuid;
  v_high uuid;
  v_conversation public.conversations;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if p_recipient is null or p_recipient = v_uid then
    raise exception using errcode = 'P0001', message = 'CANNOT_MESSAGE_SELF';
  end if;

  select * into v_target from public.profiles p where p.user_id = p_recipient;
  if not found then
    raise exception using errcode = 'P0001', message = 'USER_NOT_FOUND';
  end if;

  if public.is_account_suspended(v_uid) then
    raise exception using errcode = '42501', message = 'ACCOUNT_SUSPENDED';
  end if;
  if public.is_account_suspended(p_recipient) then
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
  end if;

  -- A private profile accepts messages only from an accepted connection.
  if v_target.profile_visibility = 'PRIVATE'
     and not exists (
       select 1 from public.connection_requests r
       where r.status = 'ACCEPTED'
         and ((r.sender_id = v_uid and r.recipient_id = p_recipient)
           or (r.sender_id = p_recipient and r.recipient_id = v_uid))
     ) then
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
  end if;

  if public.hidden_pair(v_uid, p_recipient) then
    raise exception using errcode = '42501', message = 'BLOCKED';
  end if;

  v_low := least(v_uid, p_recipient);
  v_high := greatest(v_uid, p_recipient);

  select * into v_conversation
  from public.conversations c
  where c.pair_low = v_low and c.pair_high = v_high;

  if found then
    return v_conversation;
  end if;

  begin
    insert into public.conversations (pair_low, pair_high, created_by)
    values (v_low, v_high, v_uid)
    returning * into v_conversation;

    insert into public.conversation_members (conversation_id, user_id)
    values (v_conversation.id, v_low), (v_conversation.id, v_high);
  exception
    when unique_violation then
      -- Another request created the same conversation a moment ago.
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

-- ------------------------------------------------------------- send message

create or replace function public.send_message(p_conversation uuid, p_content text)
returns public.messages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conversation public.conversations;
  v_other uuid;
  v_message public.messages;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_conversation
  from public.conversations c
  where c.id = p_conversation;

  if not found then
    raise exception using errcode = 'P0001', message = 'CONVERSATION_NOT_FOUND';
  end if;

  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation and cm.user_id = v_uid
  ) then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;

  if v_conversation.status <> 'ACTIVE' then
    raise exception using errcode = 'P0001', message = 'CONVERSATION_CLOSED';
  end if;

  v_other := case when v_conversation.pair_low = v_uid
                  then v_conversation.pair_high else v_conversation.pair_low end;

  if public.hidden_pair(v_uid, v_other) then
    raise exception using errcode = '42501', message = 'BLOCKED';
  end if;
  if public.is_account_suspended(v_uid) then
    raise exception using errcode = '42501', message = 'ACCOUNT_SUSPENDED';
  end if;
  if public.is_messaging_restricted(v_uid) then
    raise exception using errcode = '42501', message = 'MESSAGING_RESTRICTED';
  end if;

  if p_content is null or char_length(btrim(p_content)) = 0 then
    raise exception using errcode = 'P0001', message = 'EMPTY_MESSAGE';
  end if;
  if char_length(p_content) > 4000 then
    raise exception using errcode = 'P0001', message = 'MESSAGE_TOO_LONG';
  end if;

  insert into public.messages (conversation_id, sender_id, content)
  values (p_conversation, v_uid, p_content)
  returning * into v_message;

  update public.conversations c
     set last_message_at = v_message.created_at,
         updated_at = v_message.created_at
   where c.id = p_conversation;

  return v_message;
end;
$$;

-- ------------------------------------------------------------ read state

create or replace function public.mark_conversation_read(p_conversation uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  update public.conversation_members cm
     set last_read_at = v_now
   where cm.conversation_id = p_conversation and cm.user_id = v_uid;

  if not found then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;

  return v_now;
end;
$$;

-- --------------------------------------------------------- conversation list

create or replace function public.list_conversations(p_limit integer default 30, p_offset integer default 0)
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
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id,
    other_user.user_id,
    other_profile.full_name,
    other_profile.username,
    other_profile.avatar_path,
    other_profile.country_of_residence,
    other_profile.city_of_residence,
    other_profile.occupation,
    c.status,
    c.last_message_at,
    (
      select left(m.content, 140)
      from public.messages m
      where m.conversation_id = c.id and m.deleted_at is null
      order by m.created_at desc, m.id desc
      limit 1
    ) as last_message_preview,
    (
      select count(*)
      from public.messages m
      where m.conversation_id = c.id
        and m.sender_id <> auth.uid()
        and m.deleted_at is null
        and (me.last_read_at is null or m.created_at > me.last_read_at)
    ) as unread_count,
    me.is_archived,
    public.conversation_can_send(c.id, auth.uid()) as can_send,
    c.created_at
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id
  join lateral (
    select case when c.pair_low = auth.uid() then c.pair_high else c.pair_low end as user_id
  ) as other_user on true
  left join public.profiles other_profile on other_profile.user_id = other_user.user_id
  where me.user_id = auth.uid()
  order by coalesce(c.last_message_at, c.created_at) desc, c.id
  limit least(greatest(coalesce(p_limit, 30), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

create or replace function public.get_conversation(p_conversation uuid)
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
  is_archived boolean,
  can_send boolean,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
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
      other_user.user_id,
      other_profile.full_name,
      other_profile.username,
      other_profile.avatar_path,
      other_profile.country_of_residence,
      other_profile.city_of_residence,
      other_profile.occupation,
      c.status,
      c.last_message_at,
      me.is_archived,
      public.conversation_can_send(c.id, auth.uid()),
      c.created_at
    from public.conversations c
    join public.conversation_members me
      on me.conversation_id = c.id and me.user_id = auth.uid()
    join lateral (
      select case when c.pair_low = auth.uid() then c.pair_high else c.pair_low end as user_id
    ) as other_user on true
    left join public.profiles other_profile on other_profile.user_id = other_user.user_id
    where c.id = p_conversation;
end;
$$;

-- ------------------------------------------------------------ message list

-- Keyset pagination: pass the oldest row you already hold as (p_before,
-- p_before_id). Deleted messages return null content and is_deleted = true.
create or replace function public.list_messages(
  p_conversation uuid,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 30
)
returns table (
  id uuid,
  sender_id uuid,
  content text,
  created_at timestamptz,
  is_deleted boolean,
  deleted_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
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
      m.id,
      m.sender_id,
      case when m.deleted_at is null then m.content else null end,
      m.created_at,
      m.deleted_at is not null,
      m.deleted_at
    from public.messages m
    where m.conversation_id = p_conversation
      and (
        p_before is null
        or m.created_at < p_before
        or (m.created_at = p_before and (p_before_id is null or m.id < p_before_id))
      )
    order by m.created_at desc, m.id desc
    limit least(greatest(coalesce(p_limit, 30), 1), 50);
end;
$$;

-- --------------------------------------------------------- delete own message

-- Soft delete only. The row and its content stay in the database, so a report
-- filed before deletion keeps its evidence. The client sees null content.
create or replace function public.delete_own_message(p_message uuid)
returns public.messages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_message public.messages;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_message from public.messages m where m.id = p_message;
  if not found then
    raise exception using errcode = 'P0001', message = 'MESSAGE_NOT_FOUND';
  end if;
  if v_message.sender_id <> v_uid then
    raise exception using errcode = '42501', message = 'NOT_MESSAGE_SENDER';
  end if;
  if v_message.deleted_at is not null then
    raise exception using errcode = 'P0001', message = 'ALREADY_DELETED';
  end if;

  update public.messages m
     set deleted_at = now(), deleted_by = v_uid, updated_at = now()
   where m.id = p_message
   returning * into v_message;

  return v_message;
end;
$$;
