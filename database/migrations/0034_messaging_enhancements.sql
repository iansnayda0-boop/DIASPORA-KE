-- 0034: Verified-member private messaging enhancements.
--
-- Adds verified-member discovery, attachments, message editing, replies,
-- per-message read receipts, messaging privacy settings, and presence.
-- Reuses existing conversations, messages, blocks, and reports tables.

-- --------------------------------------------------------------- message_type
-- Add new message types to the existing enum.
alter type public.message_type add value if not exists 'IMAGE';
alter type public.message_type add value if not exists 'FILE';
alter type public.message_type add value if not exists 'SYSTEM';

-- --------------------------------------------------------------- messages edits
alter table public.messages
  add column if not exists reply_to_message_id uuid references public.messages (id) on delete set null,
  add column if not exists edited_at timestamptz;

create index if not exists messages_reply_to_idx on public.messages (reply_to_message_id);

-- --------------------------------------------------------------- message_reads
create table if not exists public.message_reads (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  read_at timestamptz not null default now(),
  constraint message_reads_unique unique (message_id, user_id)
);

create index if not exists message_reads_message_idx on public.message_reads (message_id);
create index if not exists message_reads_user_idx on public.message_reads (user_id, read_at desc);

-- --------------------------------------------------------------- message_attachments
create table if not exists public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  uploaded_by uuid not null references auth.users (id) on delete cascade,
  storage_path text not null,
  original_filename text not null,
  mime_type text not null,
  file_size bigint not null,
  created_at timestamptz not null default now(),
  constraint message_attachments_size_check check (file_size > 0 and file_size <= 10485760),
  constraint message_attachments_mime_check check (
    mime_type in (
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'application/pdf', 'text/plain', 'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )
  )
);

create index if not exists message_attachments_message_idx on public.message_attachments (message_id);
create index if not exists message_attachments_uploader_idx on public.message_attachments (uploaded_by);

-- --------------------------------------------------------------- messaging privacy settings
create table if not exists public.messaging_privacy_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  who_can_message text not null default 'ALL_ELIGIBLE'
    check (who_can_message in ('ALL_ELIGIBLE', 'VERIFIED_ONLY', 'CONNECTIONS_ONLY', 'NOBODY')),
  show_online_status boolean not null default true,
  show_last_seen boolean not null default true,
  enable_read_receipts boolean not null default true,
  allow_attachments boolean not null default true,
  allow_message_notifications boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.messaging_read_receipt_visible(p_message uuid, p_reader uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_sender uuid;
begin
  if v_uid is null or p_reader is null then
    return false;
  end if;

  select m.sender_id into v_sender
  from public.messages m
  join public.conversation_members reader
    on reader.conversation_id = m.conversation_id
   and reader.user_id = p_reader
  where m.id = p_message;

  if not found then
    return false;
  end if;
  if p_reader = v_uid then
    return true;
  end if;
  if v_sender <> v_uid then
    return false;
  end if;

  return coalesce((
    select ps.enable_read_receipts
    from public.messaging_privacy_settings ps
    where ps.user_id = p_reader
  ), true);
end;
$$;

create or replace function public.messaging_attachments_enabled(p_conversation uuid, p_peer uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or p_peer is null or p_peer = v_uid then
    return false;
  end if;
  if not exists (
    select 1
    from public.conversation_members own_member
    join public.conversation_members peer
      on peer.conversation_id = own_member.conversation_id
    where own_member.conversation_id = p_conversation
      and own_member.user_id = v_uid
      and peer.user_id = p_peer
  ) then
    return false;
  end if;

  return coalesce((
    select ps.allow_attachments
    from public.messaging_privacy_settings ps
    where ps.user_id = p_peer
  ), true);
end;
$$;

revoke all on function public.messaging_read_receipt_visible(uuid, uuid) from public, anon;
revoke all on function public.messaging_attachments_enabled(uuid, uuid) from public, anon;
grant execute on function public.messaging_read_receipt_visible(uuid, uuid) to authenticated;
grant execute on function public.messaging_attachments_enabled(uuid, uuid) to authenticated;

-- --------------------------------------------------------------- presence
alter table public.profiles
  add column if not exists last_seen_at timestamptz;

-- --------------------------------------------------------------- RLS
alter table public.message_reads enable row level security;
alter table public.message_attachments enable row level security;
alter table public.messaging_privacy_settings enable row level security;

drop policy if exists "message_reads: participants can read" on public.message_reads;
drop policy if exists "message_attachments: participants can read" on public.message_attachments;
drop policy if exists "messaging_privacy_settings: read own" on public.messaging_privacy_settings;
drop policy if exists "messaging_privacy_settings: update own" on public.messaging_privacy_settings;
drop policy if exists "messaging_privacy_settings: insert own" on public.messaging_privacy_settings;

-- A reader can see their own receipt; the sender can see it only when the
-- reader has enabled read receipts.
create policy "message_reads: participants can read"
  on public.message_reads for select to authenticated
  using (
    (message_reads.user_id = (select auth.uid())
     or (
       exists (
         select 1
         from public.messages m
         where m.id = message_reads.message_id
           and m.sender_id = (select auth.uid())
       )
       and public.messaging_read_receipt_visible(message_reads.message_id, message_reads.user_id)
     ))
  );

-- message_attachments: participants can read attachments in their conversations
create policy "message_attachments: participants can read"
  on public.message_attachments for select to authenticated
  using (
    exists (
      select 1 from public.messages m
      join public.conversation_members cm on cm.conversation_id = m.conversation_id
      where m.id = message_attachments.message_id
        and m.deleted_at is null
        and cm.user_id = (select auth.uid())
    )
  );

-- messaging_privacy_settings: users can read and update their own
create policy "messaging_privacy_settings: read own"
  on public.messaging_privacy_settings for select to authenticated
  using (user_id = auth.uid());

create policy "messaging_privacy_settings: update own"
  on public.messaging_privacy_settings for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "messaging_privacy_settings: insert own"
  on public.messaging_privacy_settings for insert to authenticated
  with check (user_id = auth.uid());

-- --------------------------------------------------------------- helper: is verified member
create or replace function public.is_verified_member(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = p_user
      and ur.is_active
      and (ur.expires_at is null or ur.expires_at > now())
      and r.is_active
      and r.slug = 'verified_member'
  );
$$;

revoke all on function public.is_verified_member(uuid) from public, anon, authenticated;

-- --------------------------------------------------------------- verified member discovery
create or replace function public.discover_verified_members(
  p_search text default null,
  p_country text default null,
  p_city text default null,
  p_profession text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  full_name text,
  username text,
  avatar_path text,
  country text,
  city text,
  occupation text,
  bio text,
  is_online boolean,
  last_seen_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_country text := nullif(btrim(coalesce(p_country, '')), '');
  v_city text := nullif(btrim(coalesce(p_city, '')), '');
  v_profession text := nullif(btrim(coalesce(p_profession, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 51);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if public.is_account_suspended(v_uid) then
    raise exception using errcode = '42501', message = 'ACCOUNT_SUSPENDED';
  end if;
  if public.is_messaging_restricted(v_uid) then
    raise exception using errcode = '42501', message = 'MESSAGING_RESTRICTED';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = v_uid and u.email_confirmed_at is not null
  ) then
    raise exception using errcode = '42501', message = 'EMAIL_NOT_VERIFIED';
  end if;

  return query
    select
      p.user_id,
      p.full_name,
      p.username,
      p.avatar_path,
      p.country_of_residence,
      p.city_of_residence,
      p.occupation,
      p.bio,
      (coalesce(ps.show_online_status, true)
        and p.last_seen_at is not null
        and p.last_seen_at > now() - interval '5 minutes') as is_online,
      case when coalesce(ps.show_last_seen, true) then p.last_seen_at else null end as last_seen_at
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.user_id
    join public.roles r on r.id = ur.role_id
    left join public.messaging_privacy_settings ps on ps.user_id = p.user_id
    where r.slug = 'verified_member'
      and ur.is_active
      and (ur.expires_at is null or ur.expires_at > now())
      and r.is_active
      and p.user_id <> v_uid
      and p.discoverable = true
      and p.profile_visibility in ('PUBLIC', 'MEMBERS')
      and not public.hidden_pair(v_uid, p.user_id)
      and (v_search is null
           or p.full_name ilike '%' || v_search || '%'
           or p.username ilike '%' || v_search || '%'
           or p.occupation ilike '%' || v_search || '%'
           or p.bio ilike '%' || v_search || '%')
      and (v_country is null or p.country_of_residence = v_country)
      and (v_city is null or p.city_of_residence = v_city)
      and (v_profession is null or p.occupation ilike '%' || v_profession || '%')
    order by p.full_name nulls last, p.user_id
    limit v_limit
    offset v_offset;
end;
$$;

-- --------------------------------------------------------------- grant permissions
revoke all on table public.message_reads, public.message_attachments,
  public.messaging_privacy_settings from public, anon, authenticated;
grant select on public.message_reads to authenticated;
grant select on public.message_attachments to authenticated;
grant select, insert, update on public.messaging_privacy_settings to authenticated;
revoke all on function public.discover_verified_members(text, text, text, text, integer, integer)
  from public, anon;
grant execute on function public.discover_verified_members(text, text, text, text, integer, integer) to authenticated;

-- --------------------------------------------------------------- private attachments
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'message-attachments',
  'message-attachments',
  false,
  10485760,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'application/pdf', 'text/plain', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "message attachments: participants can read" on storage.objects;
drop policy if exists "message attachments: members can upload" on storage.objects;
drop policy if exists "message attachments: uploader can clean orphan" on storage.objects;

create policy "message attachments: participants can read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'message-attachments'
    and exists (
      select 1
      from public.message_attachments ma
      join public.messages m on m.id = ma.message_id
      join public.conversation_members cm on cm.conversation_id = m.conversation_id
      where ma.storage_path = storage.objects.name
        and m.deleted_at is null
        and cm.user_id = (select auth.uid())
    )
  );

create policy "message attachments: members can upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'message-attachments'
    and storage.objects.name ~
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and split_part(storage.objects.name, '/', 2) = (select auth.uid())::text
    and exists (
      select 1
      from public.conversations c
      join public.conversation_members own_member
        on own_member.conversation_id = c.id
       and own_member.user_id = (select auth.uid())
      join public.conversation_members peer
        on peer.conversation_id = c.id
       and peer.user_id <> (select auth.uid())
      where c.id::text = split_part(storage.objects.name, '/', 1)
        and c.status = 'ACTIVE'
        and public.conversation_can_send(c.id, (select auth.uid()))
        and public.messaging_attachments_enabled(c.id, peer.user_id)
    )
  );

create policy "message attachments: uploader can clean orphan"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'message-attachments'
    and split_part(storage.objects.name, '/', 2) = (select auth.uid())::text
    and not exists (
      select 1
      from public.message_attachments ma
      where ma.storage_path = storage.objects.name
    )
  );

-- --------------------------------------------------------------- private realtime
drop policy if exists "messaging realtime: members can receive" on realtime.messages;
drop policy if exists "messaging realtime: members can publish" on realtime.messages;

create policy "messaging realtime: members can receive"
  on realtime.messages for select to authenticated
  using (
    extension in ('broadcast', 'presence')
    and (
      (select realtime.topic()) = ('messaging-inbox:' || (select auth.uid())::text)
      or exists (
        select 1
        from public.conversations c
        where ('messaging:' || c.id::text) = (select realtime.topic())
          and c.status = 'ACTIVE'
          and (c.pair_low = (select auth.uid()) or c.pair_high = (select auth.uid()))
          and not public.hidden_pair(
            (select auth.uid()),
            case when c.pair_low = (select auth.uid()) then c.pair_high else c.pair_low end
          )
        )
    )
  );

create policy "messaging realtime: members can publish"
  on realtime.messages for insert to authenticated
  with check (
    exists (
      select 1
      from public.conversations c
      where ('messaging:' || c.id::text) = (select realtime.topic())
        and c.status = 'ACTIVE'
        and (c.pair_low = (select auth.uid()) or c.pair_high = (select auth.uid()))
        and not public.hidden_pair(
          (select auth.uid()),
          case when c.pair_low = (select auth.uid()) then c.pair_high else c.pair_low end
        )
        and (
          (
            extension = 'broadcast'
            and public.conversation_can_send(c.id, (select auth.uid()))
          )
          or (
            extension = 'presence'
            and exists (
              select 1 from auth.users u
              where u.id = (select auth.uid()) and u.email_confirmed_at is not null
            )
            and coalesce((
              select ps.show_online_status
              from public.messaging_privacy_settings ps
              where ps.user_id = (select auth.uid())
            ), true)
          )
        )
    )
  );

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_reads'
  ) then
    execute 'alter publication supabase_realtime add table public.message_reads';
  end if;
end;
$$;
