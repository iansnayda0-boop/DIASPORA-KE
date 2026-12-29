-- 0035: Messaging RPCs with member, privacy, and participant checks.

alter table public.messages
  drop constraint if exists messages_content_length,
  drop constraint if exists messages_content_not_blank;

alter table public.messages
  add constraint messages_content_length check (
    char_length(content) <= 4000
    and (message_type in ('IMAGE', 'FILE') or char_length(content) >= 1)
  ),
  add constraint messages_content_not_blank check (
    message_type in ('IMAGE', 'FILE') or char_length(btrim(content)) > 0
  );

alter table public.message_attachments
  drop constraint if exists message_attachments_filename_check,
  drop constraint if exists message_attachments_path_check;

alter table public.message_attachments
  add constraint message_attachments_filename_check
    check (char_length(btrim(original_filename)) between 1 and 255),
  add constraint message_attachments_path_check
    check (storage_path ~
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');

create or replace function public.conversation_can_send(p_conversation uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
    and p_user = auth.uid()
    and exists (
      select 1
      from public.conversations c
      join public.conversation_members own_member
        on own_member.conversation_id = c.id
       and own_member.user_id = p_user
      join public.conversation_members peer
        on peer.conversation_id = c.id
       and peer.user_id <> p_user
      left join public.messaging_privacy_settings ps on ps.user_id = peer.user_id
      where c.id = p_conversation
        and c.status = 'ACTIVE'
        and exists (
          select 1 from auth.users u
          where u.id = p_user and u.email_confirmed_at is not null
        )
        and not public.hidden_pair(p_user, peer.user_id)
        and not public.is_messaging_restricted(p_user)
        and not public.is_account_suspended(peer.user_id)
        and (
          coalesce(ps.who_can_message, 'ALL_ELIGIBLE') = 'ALL_ELIGIBLE'
          or (
            coalesce(ps.who_can_message, 'ALL_ELIGIBLE') = 'VERIFIED_ONLY'
            and public.is_verified_member(p_user)
          )
          or (
            coalesce(ps.who_can_message, 'ALL_ELIGIBLE') = 'CONNECTIONS_ONLY'
            and exists (
              select 1 from public.connection_requests r
              where r.status = 'ACCEPTED'
                and r.pair_low = least(p_user, peer.user_id)
                and r.pair_high = greatest(p_user, peer.user_id)
            )
          )
        )
    );
$$;

create or replace function public.start_conversation(p_recipient uuid)
returns public.conversations
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles;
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
    raise exception using errcode = '42501', message = 'EMAIL_NOT_VERIFIED';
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

  select * into v_target
  from public.profiles p
  where p.user_id = p_recipient;
  if not found then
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

  -- Keep existing history addressable when either member later changes eligibility.
  if found then
    return v_conversation;
  end if;

  select exists (
    select 1
    from public.connection_requests r
    where r.status = 'ACCEPTED'
      and r.pair_low = v_low
      and r.pair_high = v_high
  ) into v_connected;

  if not public.is_verified_member(p_recipient)
     or (not v_target.discoverable and not v_connected) then
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
  end if;
  select coalesce(ps.who_can_message, 'ALL_ELIGIBLE')
    into v_privacy
  from (select 1) seed
  left join public.messaging_privacy_settings ps on ps.user_id = p_recipient;

  if v_target.profile_visibility = 'PRIVATE' and not v_connected then
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
  end if;
  if v_privacy = 'NOBODY'
     or (v_privacy = 'VERIFIED_ONLY' and not public.is_verified_member(v_uid))
     or (v_privacy = 'CONNECTIONS_ONLY' and not v_connected) then
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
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

drop function if exists public.send_message(uuid, text);

create or replace function public.send_message(
  p_conversation uuid,
  p_content text,
  p_reply_to uuid default null
)
returns public.messages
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
  if not exists (
    select 1 from auth.users u
    where u.id = v_uid and u.email_confirmed_at is not null
  ) then
    raise exception using errcode = '42501', message = 'EMAIL_NOT_VERIFIED';
  end if;
  if not public.conversation_can_send(p_conversation, v_uid) then
    if not exists (select 1 from public.conversations c where c.id = p_conversation) then
      raise exception using errcode = 'P0001', message = 'CONVERSATION_NOT_FOUND';
    end if;
    if not exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = p_conversation and cm.user_id = v_uid
    ) then
      raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
    end if;
    if public.is_messaging_restricted(v_uid) then
      raise exception using errcode = '42501', message = 'MESSAGING_RESTRICTED';
    end if;
    if public.hidden_pair(
      v_uid,
      (select case when c.pair_low = v_uid then c.pair_high else c.pair_low end
       from public.conversations c where c.id = p_conversation)
    ) then
      raise exception using errcode = '42501', message = 'BLOCKED';
    end if;
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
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

  insert into public.messages (conversation_id, sender_id, content, message_type, reply_to_message_id)
  values (p_conversation, v_uid, btrim(p_content), 'TEXT', p_reply_to)
  returning * into v_message;

  update public.conversations c
  set last_message_at = v_message.created_at,
      updated_at = v_message.created_at
  where c.id = p_conversation;
  return v_message;
end;
$$;

create or replace function public.send_message_attachment(
  p_conversation uuid,
  p_storage_path text,
  p_original_filename text,
  p_mime_type text,
  p_file_size bigint,
  p_caption text default null,
  p_reply_to uuid default null
)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_peer uuid;
  v_message public.messages;
  v_message_type public.message_type;
  v_filename text := btrim(coalesce(p_original_filename, ''));
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = v_uid and u.email_confirmed_at is not null
  ) then
    raise exception using errcode = '42501', message = 'EMAIL_NOT_VERIFIED';
  end if;
  if not public.conversation_can_send(p_conversation, v_uid) then
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
  end if;
  select case when c.pair_low = v_uid then c.pair_high else c.pair_low end
    into v_peer
  from public.conversations c
  where c.id = p_conversation;
  if v_peer is null then
    raise exception using errcode = 'P0001', message = 'CONVERSATION_NOT_FOUND';
  end if;
  if not public.messaging_attachments_enabled(p_conversation, v_peer) then
    raise exception using errcode = 'P0001', message = 'ATTACHMENTS_NOT_ALLOWED';
  end if;
  if p_storage_path is null
     or p_storage_path !~ (
       '^' || p_conversation::text || '/' || v_uid::text ||
       '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     )
     or v_filename = ''
     or char_length(v_filename) > 255
     or p_file_size < 1
     or p_file_size > 10485760
     or p_mime_type not in (
       'image/jpeg', 'image/png', 'image/webp', 'image/gif',
       'application/pdf', 'text/plain', 'application/msword',
       'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
     ) then
    raise exception using errcode = 'P0001', message = 'INVALID_ATTACHMENT';
  end if;
  if p_caption is not null and char_length(btrim(p_caption)) > 500 then
    raise exception using errcode = 'P0001', message = 'MESSAGE_TOO_LONG';
  end if;
  if p_reply_to is not null and not exists (
    select 1
    from public.messages m
    where m.id = p_reply_to and m.conversation_id = p_conversation
  ) then
    raise exception using errcode = 'P0001', message = 'INVALID_REPLY_TARGET';
  end if;
  if not exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'message-attachments'
      and o.name = p_storage_path
      and coalesce(o.owner::text, o.owner_id) = v_uid::text
  ) then
    raise exception using errcode = 'P0001', message = 'INVALID_ATTACHMENT';
  end if;

  v_message_type := case when p_mime_type like 'image/%' then 'IMAGE'::public.message_type else 'FILE'::public.message_type end;
  insert into public.messages (
    conversation_id, sender_id, content, message_type, reply_to_message_id
  )
  values (
    p_conversation, v_uid, btrim(coalesce(p_caption, '')), v_message_type, p_reply_to
  )
  returning * into v_message;

  insert into public.message_attachments (
    message_id, uploaded_by, storage_path, original_filename, mime_type, file_size
  )
  values (
    v_message.id, v_uid, p_storage_path, v_filename, p_mime_type, p_file_size
  );

  update public.conversations c
  set last_message_at = v_message.created_at,
      updated_at = v_message.created_at
  where c.id = p_conversation;
  return v_message;
end;
$$;

create or replace function public.edit_message(p_message uuid, p_content text)
returns public.messages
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
  select * into v_message from public.messages m where m.id = p_message;
  if not found then
    raise exception using errcode = 'P0001', message = 'MESSAGE_NOT_FOUND';
  end if;
  if v_message.sender_id <> v_uid then
    raise exception using errcode = '42501', message = 'NOT_MESSAGE_SENDER';
  end if;
  if v_message.message_type <> 'TEXT' or v_message.deleted_at is not null then
    raise exception using errcode = 'P0001', message = 'MESSAGE_NOT_EDITABLE';
  end if;
  if not public.conversation_can_send(v_message.conversation_id, v_uid) then
    raise exception using errcode = 'P0001', message = 'MESSAGING_RECIPIENT_UNAVAILABLE';
  end if;
  if p_content is null or char_length(btrim(p_content)) = 0 then
    raise exception using errcode = 'P0001', message = 'EMPTY_MESSAGE';
  end if;
  if char_length(p_content) > 4000 then
    raise exception using errcode = 'P0001', message = 'MESSAGE_TOO_LONG';
  end if;

  update public.messages m
  set content = btrim(p_content),
      edited_at = now(),
      updated_at = now()
  where m.id = p_message
  returning * into v_message;
  return v_message;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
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

  if coalesce((
    select ps.enable_read_receipts
    from public.messaging_privacy_settings ps
    where ps.user_id = v_uid
  ), true) then
    insert into public.message_reads (message_id, user_id, read_at)
    select m.id, v_uid, v_now
    from public.messages m
    where m.conversation_id = p_conversation
      and m.sender_id <> v_uid
    on conflict (message_id, user_id) do nothing;
  end if;
  return v_now;
end;
$$;

create or replace function public.mark_message_read(p_message uuid)
returns void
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
  select * into v_message from public.messages m where m.id = p_message;
  if not found then
    raise exception using errcode = 'P0001', message = 'MESSAGE_NOT_FOUND';
  end if;
  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = v_message.conversation_id and cm.user_id = v_uid
  ) then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;
  if v_message.sender_id = v_uid then
    return;
  end if;

  update public.conversation_members cm
  set last_read_at = greatest(coalesce(cm.last_read_at, v_message.created_at), v_message.created_at)
  where cm.conversation_id = v_message.conversation_id and cm.user_id = v_uid;

  if coalesce((
    select ps.enable_read_receipts
    from public.messaging_privacy_settings ps
    where ps.user_id = v_uid
  ), true) then
    insert into public.message_reads (message_id, user_id)
    values (p_message, v_uid)
    on conflict (message_id, user_id) do nothing;
  end if;
end;
$$;

drop function if exists public.list_messages(uuid, timestamptz, uuid, integer);

create function public.list_messages(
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
  deleted_at timestamptz,
  reply_to_message_id uuid,
  edited_at timestamptz,
  message_type public.message_type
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
  select m.id, m.sender_id,
         case when m.deleted_at is null then m.content else null end,
         m.created_at, m.deleted_at is not null, m.deleted_at,
         m.reply_to_message_id, m.edited_at, m.message_type
  from public.messages m
  where m.conversation_id = p_conversation
    and (
      p_before is null
      or m.created_at < p_before
      or (m.created_at = p_before and (p_before_id is null or m.id < p_before_id))
    )
  order by m.created_at desc, m.id desc
  limit least(greatest(coalesce(p_limit, 30), 1), 51);
end;
$$;

drop function if exists public.get_message_reads(uuid);

create function public.get_message_reads(p_message uuid)
returns table (user_id uuid, read_at timestamptz)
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
    select 1 from public.messages m
    where m.id = p_message and m.sender_id = auth.uid()
  ) then
    raise exception using errcode = '42501', message = 'NOT_MESSAGE_SENDER';
  end if;
  return query
  select mr.user_id, mr.read_at
  from public.message_reads mr
  where mr.message_id = p_message
    and public.messaging_read_receipt_visible(mr.message_id, mr.user_id);
end;
$$;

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
  last_seen_at timestamptz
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
    case when coalesce(ps.show_last_seen, true) then p.last_seen_at else null end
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
  last_seen_at timestamptz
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
    case when coalesce(ps.show_last_seen, true) then p.last_seen_at else null end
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

create or replace function public.get_messaging_privacy(p_user uuid default null)
returns public.messaging_privacy_settings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_settings public.messaging_privacy_settings;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if p_user is not null and p_user <> v_uid then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  insert into public.messaging_privacy_settings (user_id)
  values (v_uid)
  on conflict (user_id) do nothing;
  select * into v_settings
  from public.messaging_privacy_settings ps
  where ps.user_id = v_uid;
  return v_settings;
end;
$$;

create or replace function public.update_messaging_privacy(
  p_who_can_message text default null,
  p_show_online_status boolean default null,
  p_show_last_seen boolean default null,
  p_enable_read_receipts boolean default null,
  p_allow_attachments boolean default null,
  p_allow_message_notifications boolean default null
)
returns public.messaging_privacy_settings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_settings public.messaging_privacy_settings;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  insert into public.messaging_privacy_settings (user_id)
  values (v_uid)
  on conflict (user_id) do nothing;

  update public.messaging_privacy_settings ps
  set who_can_message = coalesce(p_who_can_message, ps.who_can_message),
      show_online_status = coalesce(p_show_online_status, ps.show_online_status),
      show_last_seen = coalesce(p_show_last_seen, ps.show_last_seen),
      enable_read_receipts = coalesce(p_enable_read_receipts, ps.enable_read_receipts),
      allow_attachments = coalesce(p_allow_attachments, ps.allow_attachments),
      allow_message_notifications = coalesce(p_allow_message_notifications, ps.allow_message_notifications),
      updated_at = now()
  where ps.user_id = v_uid
  returning * into v_settings;
  return v_settings;
end;
$$;

create or replace function public.update_presence()
returns void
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
  if exists (
    select 1 from public.messaging_privacy_settings ps
    where ps.user_id = v_uid
      and (ps.show_online_status or ps.show_last_seen)
  ) or not exists (
    select 1 from public.messaging_privacy_settings ps where ps.user_id = v_uid
  ) then
    update public.profiles p set last_seen_at = now() where p.user_id = v_uid;
  end if;
end;
$$;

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
    and (cm.last_read_at is null or m.created_at > cm.last_read_at);
  return v_count;
end;
$$;

revoke all on function public.conversation_can_send(uuid, uuid) from public, anon;
revoke all on function public.start_conversation(uuid) from public, anon;
revoke all on function public.send_message(uuid, text, uuid) from public, anon;
revoke all on function public.send_message_attachment(uuid, text, text, text, bigint, text, uuid) from public, anon;
revoke all on function public.edit_message(uuid, text) from public, anon;
revoke all on function public.delete_own_message(uuid) from public, anon;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
revoke all on function public.mark_message_read(uuid) from public, anon;
revoke all on function public.list_messages(uuid, timestamptz, uuid, integer) from public, anon;
revoke all on function public.get_message_reads(uuid) from public, anon;
revoke all on function public.list_conversations(integer, integer) from public, anon;
revoke all on function public.get_conversation(uuid) from public, anon;
revoke all on function public.get_messaging_privacy(uuid) from public, anon;
revoke all on function public.update_messaging_privacy(text, boolean, boolean, boolean, boolean, boolean) from public, anon;
revoke all on function public.update_presence() from public, anon;
revoke all on function public.get_unread_message_count() from public, anon;

grant execute on function public.conversation_can_send(uuid, uuid) to authenticated;
grant execute on function public.start_conversation(uuid) to authenticated;
grant execute on function public.send_message(uuid, text, uuid) to authenticated;
grant execute on function public.send_message_attachment(uuid, text, text, text, bigint, text, uuid) to authenticated;
grant execute on function public.edit_message(uuid, text) to authenticated;
grant execute on function public.delete_own_message(uuid) to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
grant execute on function public.mark_message_read(uuid) to authenticated;
grant execute on function public.list_messages(uuid, timestamptz, uuid, integer) to authenticated;
grant execute on function public.get_message_reads(uuid) to authenticated;
grant execute on function public.list_conversations(integer, integer) to authenticated;
grant execute on function public.get_conversation(uuid) to authenticated;
grant execute on function public.get_messaging_privacy(uuid) to authenticated;
grant execute on function public.update_messaging_privacy(text, boolean, boolean, boolean, boolean, boolean) to authenticated;
grant execute on function public.update_presence() to authenticated;
grant execute on function public.get_unread_message_count() to authenticated;
