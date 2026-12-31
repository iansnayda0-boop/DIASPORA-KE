-- 0050: Temporary status updates.
--
-- Adds text, photo and video statuses with 24-hour expiry, privacy controls,
-- views, reactions, private replies through the existing messaging module,
-- a private storage bucket and notification preference support.
--
-- Security model:
--   * Clients cannot insert, update or delete status tables directly. Every
--     write goes through a SECURITY DEFINER function that reads auth.uid().
--   * Status visibility is enforced in status_can_view(), used by RLS and by
--     the private storage bucket policies.
--   * Viewer lists are available only to the status owner.
--   * Expired rows are hidden immediately and cleaned up by a database job.
--
-- Configured limits: text 700 characters, caption 300 characters, image 10 MB,
-- video 50 MB and 60 seconds. Status lifetime is 24 hours.

-- ------------------------------------------------- notification preference
alter table public.notification_preferences
  add column if not exists statuses boolean not null default true;

-- ------------------------------------------------------------- privacy
create table if not exists public.status_privacy_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  visibility_status text not null default 'ALL_ELIGIBLE',
  updated_at timestamptz not null default now(),
  constraint status_privacy_settings_visibility_check
    check (visibility_status in ('ALL_ELIGIBLE', 'CONNECTIONS', 'SELECTED', 'EXCEPT_SELECTED'))
);

create table if not exists public.status_privacy_allowed_members (
  id uuid primary key default gen_random_uuid(),
  status_owner_id uuid not null references auth.users (id) on delete cascade,
  allowed_user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint status_privacy_allowed_not_self check (status_owner_id <> allowed_user_id),
  constraint status_privacy_allowed_unique unique (status_owner_id, allowed_user_id)
);

create table if not exists public.status_privacy_exclusions (
  id uuid primary key default gen_random_uuid(),
  status_owner_id uuid not null references auth.users (id) on delete cascade,
  excluded_user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint status_privacy_exclusions_not_self check (status_owner_id <> excluded_user_id),
  constraint status_privacy_exclusions_unique unique (status_owner_id, excluded_user_id)
);

create index if not exists status_privacy_allowed_owner_idx
  on public.status_privacy_allowed_members (status_owner_id);
create index if not exists status_privacy_exclusions_owner_idx
  on public.status_privacy_exclusions (status_owner_id);

-- --------------------------------------------------------------- statuses
create table if not exists public.statuses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status_type text not null,
  content text,
  media_path text,
  media_mime_type text,
  media_size_bytes bigint,
  media_duration_seconds numeric(6, 2),
  caption text,
  background_style text not null default 'forest',
  text_style jsonb not null default '{}'::jsonb,
  visibility_status text not null default 'ALL_ELIGIBLE',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  updated_at timestamptz not null default now(),

  constraint statuses_type_check check (status_type in ('TEXT', 'PHOTO', 'VIDEO')),
  constraint statuses_visibility_check
    check (visibility_status in ('ALL_ELIGIBLE', 'CONNECTIONS', 'SELECTED', 'EXCEPT_SELECTED')),
  constraint statuses_expiry_check check (expires_at > created_at),
  constraint statuses_content_length check (content is null or char_length(content) <= 700),
  constraint statuses_caption_length check (caption is null or char_length(caption) <= 300),
  constraint statuses_background_length check (char_length(background_style) between 1 and 40),
  constraint statuses_shape_check check (
    (status_type = 'TEXT' and content is not null and char_length(btrim(content)) > 0
      and media_path is null)
    or
    (status_type in ('PHOTO', 'VIDEO') and media_path is not null
      and media_mime_type is not null and media_size_bytes is not null and media_size_bytes > 0)
  ),
  constraint statuses_media_size_check check (
    media_size_bytes is null
    or (status_type = 'PHOTO' and media_size_bytes <= 10485760)
    or (status_type = 'VIDEO' and media_size_bytes <= 52428800)
  ),
  constraint statuses_video_duration_check check (
    status_type <> 'VIDEO'
    or (media_duration_seconds is not null
      and media_duration_seconds > 0 and media_duration_seconds <= 60)
  )
);

create unique index if not exists statuses_media_path_unique
  on public.statuses (media_path) where media_path is not null;
create index if not exists statuses_user_created_idx
  on public.statuses (user_id, created_at desc);
create index if not exists statuses_expires_idx
  on public.statuses (expires_at);

-- --------------------------------------------------------- views / reactions
create table if not exists public.status_views (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.statuses (id) on delete cascade,
  viewer_id uuid not null references auth.users (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  constraint status_views_unique unique (status_id, viewer_id)
);

create index if not exists status_views_status_idx
  on public.status_views (status_id, viewed_at desc);
create index if not exists status_views_viewer_idx
  on public.status_views (viewer_id);

create table if not exists public.status_reactions (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.statuses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reaction_type text not null,
  created_at timestamptz not null default now(),
  constraint status_reactions_type_check
    check (reaction_type in ('❤️', '😊', '😂', '🔥', '🎉', '👍')),
  constraint status_reactions_user_unique unique (status_id, user_id)
);

create index if not exists status_reactions_status_idx
  on public.status_reactions (status_id);

-- -------------------------------------------------------------- replies
create table if not exists public.status_replies (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.statuses (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint status_replies_message_unique unique (message_id)
);

create index if not exists status_replies_status_idx
  on public.status_replies (status_id, created_at desc);
create index if not exists status_replies_sender_idx
  on public.status_replies (sender_id, created_at desc);

-- --------------------------------------------------- publishing eligibility
create or replace function public.can_publish_status()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
    and exists (
      select 1 from auth.users u
      where u.id = auth.uid()
        and u.email_confirmed_at is not null
    )
    and not public.is_account_suspended(auth.uid())
    and not public.is_messaging_restricted(auth.uid());
$$;

-- Visibility check for the current user only. SECURITY DEFINER avoids RLS
-- recursion on the privacy lists.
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
            else false
          end
        )
      )
  );
$$;

-- --------------------------------------------------------- privacy functions
create or replace function public.get_my_status_privacy()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_visibility text;
  v_allowed uuid[];
  v_excluded uuid[];
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select p.visibility_status into v_visibility
  from public.status_privacy_settings p where p.user_id = v_uid;
  v_visibility := coalesce(v_visibility, 'ALL_ELIGIBLE');
  select coalesce(array_agg(a.allowed_user_id order by a.allowed_user_id), '{}'::uuid[])
    into v_allowed
  from public.status_privacy_allowed_members a where a.status_owner_id = v_uid;
  select coalesce(array_agg(e.excluded_user_id order by e.excluded_user_id), '{}'::uuid[])
    into v_excluded
  from public.status_privacy_exclusions e where e.status_owner_id = v_uid;
  return jsonb_build_object(
    'visibilityStatus', v_visibility,
    'allowedUserIds', to_jsonb(v_allowed),
    'excludedUserIds', to_jsonb(v_excluded)
  );
end;
$$;

create or replace function public.update_status_privacy(
  p_visibility text,
  p_allowed uuid[] default '{}',
  p_excluded uuid[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_allowed uuid[];
  v_excluded uuid[];
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if p_visibility is null
     or p_visibility not in ('ALL_ELIGIBLE', 'CONNECTIONS', 'SELECTED', 'EXCEPT_SELECTED') then
    raise exception using errcode = 'P0001', message = 'STATUS_INVALID_VISIBILITY';
  end if;

  select coalesce(array_agg(distinct x order by x), '{}'::uuid[])
    into v_excluded
  from unnest(coalesce(p_excluded, '{}'::uuid[])) as x
  where x is not null and x <> v_uid;

  select coalesce(array_agg(distinct x order by x), '{}'::uuid[])
    into v_allowed
  from unnest(coalesce(p_allowed, '{}'::uuid[])) as x
  where x is not null and x <> v_uid and not (x = any(v_excluded));

  if exists (
    select 1 from unnest(v_allowed || v_excluded) as x
    where not exists (select 1 from public.profiles p where p.user_id = x)
  ) then
    raise exception using errcode = 'P0001', message = 'STATUS_INVALID_MEMBER';
  end if;
  if p_visibility = 'SELECTED' and coalesce(array_length(v_allowed, 1), 0) = 0 then
    raise exception using errcode = 'P0001', message = 'STATUS_AUDIENCE_REQUIRED';
  end if;

  insert into public.status_privacy_settings (user_id, visibility_status, updated_at)
  values (v_uid, p_visibility, now())
  on conflict (user_id) do update
    set visibility_status = excluded.visibility_status,
        updated_at = now();

  -- Privacy changes apply to active statuses as well as future ones.
  update public.statuses s
     set visibility_status = p_visibility,
         updated_at = now()
   where s.user_id = v_uid
     and s.expires_at > now();

  delete from public.status_privacy_allowed_members where status_owner_id = v_uid;
  delete from public.status_privacy_exclusions where status_owner_id = v_uid;

  if coalesce(array_length(v_allowed, 1), 0) > 0 then
    insert into public.status_privacy_allowed_members (status_owner_id, allowed_user_id)
    select v_uid, x from unnest(v_allowed) as x
    on conflict (status_owner_id, allowed_user_id) do nothing;
  end if;
  if coalesce(array_length(v_excluded, 1), 0) > 0 then
    insert into public.status_privacy_exclusions (status_owner_id, excluded_user_id)
    select v_uid, x from unnest(v_excluded) as x
    on conflict (status_owner_id, excluded_user_id) do nothing;
  end if;

  return jsonb_build_object(
    'visibilityStatus', p_visibility,
    'allowedUserIds', to_jsonb(v_allowed),
    'excludedUserIds', to_jsonb(v_excluded)
  );
end;
$$;

-- ---------------------------------------------------------- publish status
create or replace function public.publish_status(
  p_status_type text,
  p_content text default null,
  p_media_path text default null,
  p_media_mime_type text default null,
  p_media_size_bytes bigint default null,
  p_media_duration_seconds numeric default null,
  p_caption text default null,
  p_background_style text default 'forest',
  p_text_style jsonb default '{}'::jsonb
)
returns public.statuses
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_visibility text;
  v_content text := nullif(btrim(coalesce(p_content, '')), '');
  v_caption text := nullif(btrim(coalesce(p_caption, '')), '');
  v_background text := coalesce(nullif(btrim(coalesce(p_background_style, '')), ''), 'forest');
  v_row public.statuses;
begin
  if not public.can_publish_status() then
    raise exception using errcode = '42501', message = 'STATUS_NOT_VERIFIED';
  end if;
  if p_status_type is null or p_status_type not in ('TEXT', 'PHOTO', 'VIDEO') then
    raise exception using errcode = 'P0001', message = 'STATUS_INVALID_TYPE';
  end if;

  if p_status_type = 'TEXT' then
    if v_content is null then
      raise exception using errcode = 'P0001', message = 'STATUS_CONTENT_REQUIRED';
    end if;
    if char_length(v_content) > 700 then
      raise exception using errcode = 'P0001', message = 'STATUS_CONTENT_TOO_LONG';
    end if;
    p_media_path := null;
    p_media_mime_type := null;
    p_media_size_bytes := null;
    p_media_duration_seconds := null;
    v_caption := null;
  else
    if p_media_path is null
       or p_media_path !~ ('^' || v_uid::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|mp4|webm|mov)$') then
      raise exception using errcode = 'P0001', message = 'STATUS_INVALID_MEDIA';
    end if;
    if p_status_type = 'PHOTO' then
      if p_media_mime_type not in ('image/jpeg', 'image/png', 'image/webp')
         or p_media_size_bytes is null or p_media_size_bytes <= 0
         or p_media_size_bytes > 10485760 then
        raise exception using errcode = 'P0001', message = 'STATUS_INVALID_MEDIA';
      end if;
      p_media_duration_seconds := null;
    else
      if p_media_mime_type not in ('video/mp4', 'video/webm', 'video/quicktime')
         or p_media_size_bytes is null or p_media_size_bytes <= 0
         or p_media_size_bytes > 52428800 then
        raise exception using errcode = 'P0001', message = 'STATUS_INVALID_MEDIA';
      end if;
      if p_media_duration_seconds is null
         or p_media_duration_seconds <= 0 or p_media_duration_seconds > 60 then
        raise exception using errcode = 'P0001', message = 'STATUS_INVALID_DURATION';
      end if;
    end if;
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'diaspora-status-media' and o.name = p_media_path
    ) then
      raise exception using errcode = 'P0001', message = 'STATUS_MEDIA_NOT_FOUND';
    end if;
    if exists (select 1 from public.statuses s where s.media_path = p_media_path) then
      raise exception using errcode = 'P0001', message = 'STATUS_MEDIA_ALREADY_USED';
    end if;
    if v_caption is not null and char_length(v_caption) > 300 then
      raise exception using errcode = 'P0001', message = 'STATUS_CAPTION_TOO_LONG';
    end if;
    v_content := null;
  end if;

  select p.visibility_status into v_visibility
  from public.status_privacy_settings p where p.user_id = v_uid;
  v_visibility := coalesce(v_visibility, 'ALL_ELIGIBLE');
  if v_visibility = 'SELECTED' and not exists (
    select 1 from public.status_privacy_allowed_members a
    where a.status_owner_id = v_uid
  ) then
    v_visibility := 'ALL_ELIGIBLE';
  end if;

  insert into public.statuses (
    user_id, status_type, content, media_path, media_mime_type,
    media_size_bytes, media_duration_seconds, caption, background_style,
    text_style, visibility_status, created_at, expires_at, updated_at
  )
  values (
    v_uid, p_status_type, v_content, p_media_path, p_media_mime_type,
    p_media_size_bytes, p_media_duration_seconds, v_caption, v_background,
    coalesce(p_text_style, '{}'::jsonb), v_visibility,
    now(), now() + interval '24 hours', now()
  )
  returning * into v_row;
  return v_row;
end;
$$;

-- ------------------------------------------------------------ read functions
create or replace function public.list_status_feed()
returns table (
  status_id uuid,
  owner_id uuid,
  full_name text,
  username text,
  avatar_path text,
  status_type text,
  content text,
  caption text,
  media_path text,
  media_mime_type text,
  media_size_bytes bigint,
  media_duration_seconds numeric,
  background_style text,
  text_style jsonb,
  visibility_status text,
  created_at timestamptz,
  expires_at timestamptz,
  is_mine boolean,
  is_viewed boolean,
  viewer_count bigint,
  reaction_count bigint
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    s.id,
    s.user_id,
    p.full_name,
    p.username,
    p.avatar_path,
    s.status_type,
    s.content,
    s.caption,
    s.media_path,
    s.media_mime_type,
    s.media_size_bytes,
    s.media_duration_seconds,
    s.background_style,
    s.text_style,
    s.visibility_status,
    s.created_at,
    s.expires_at,
    s.user_id = auth.uid(),
    exists (
      select 1 from public.status_views v
      where v.status_id = s.id and v.viewer_id = auth.uid()
    ),
    case when s.user_id = auth.uid() then (
      select count(*) from public.status_views v where v.status_id = s.id
    ) else null end,
    (select count(*) from public.status_reactions r where r.status_id = s.id)
  from public.statuses s
  left join public.profiles p on p.user_id = s.user_id
  where auth.uid() is not null
    and s.expires_at > now()
    and public.status_can_view(s.id)
  order by s.created_at desc, s.id desc
  limit 500;
$$;

create or replace function public.get_status_detail(p_status uuid)
returns table (
  status_id uuid,
  owner_id uuid,
  full_name text,
  username text,
  avatar_path text,
  status_type text,
  content text,
  caption text,
  media_path text,
  media_mime_type text,
  media_size_bytes bigint,
  media_duration_seconds numeric,
  background_style text,
  text_style jsonb,
  visibility_status text,
  created_at timestamptz,
  expires_at timestamptz,
  is_mine boolean,
  is_viewed boolean,
  viewer_count bigint,
  reaction_count bigint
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
  if not exists (select 1 from public.statuses s where s.id = p_status) then
    raise exception using errcode = 'P0001', message = 'STATUS_NOT_FOUND';
  end if;
  if exists (select 1 from public.statuses s where s.id = p_status and s.expires_at <= now()) then
    raise exception using errcode = 'P0001', message = 'STATUS_EXPIRED';
  end if;
  if not public.status_can_view(p_status) then
    raise exception using errcode = 'P0001', message = 'STATUS_NOT_FOUND';
  end if;

  return query
  select
    s.id, s.user_id, p.full_name, p.username, p.avatar_path,
    s.status_type, s.content, s.caption, s.media_path, s.media_mime_type,
    s.media_size_bytes, s.media_duration_seconds, s.background_style,
    s.text_style, s.visibility_status, s.created_at, s.expires_at,
    s.user_id = auth.uid(),
    exists (
      select 1 from public.status_views v
      where v.status_id = s.id and v.viewer_id = auth.uid()
    ),
    case when s.user_id = auth.uid() then (
      select count(*) from public.status_views v where v.status_id = s.id
    ) else null end,
    (select count(*) from public.status_reactions r where r.status_id = s.id)
  from public.statuses s
  left join public.profiles p on p.user_id = s.user_id
  where s.id = p_status;
end;
$$;

create or replace function public.record_status_view(p_status uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_expires timestamptz;
  v_viewed timestamptz;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select s.user_id, s.expires_at into v_owner, v_expires
  from public.statuses s where s.id = p_status;
  if not found then
    raise exception using errcode = 'P0001', message = 'STATUS_NOT_FOUND';
  end if;
  if v_expires <= now() then
    raise exception using errcode = 'P0001', message = 'STATUS_EXPIRED';
  end if;
  if not public.status_can_view(p_status) then
    raise exception using errcode = 'P0001', message = 'STATUS_NOT_FOUND';
  end if;
  if v_owner = v_uid then
    return null;
  end if;

  insert into public.status_views (status_id, viewer_id, viewed_at)
  values (p_status, v_uid, now())
  on conflict (status_id, viewer_id) do nothing;
  select v.viewed_at into v_viewed
  from public.status_views v
  where v.status_id = p_status and v.viewer_id = v_uid;
  return v_viewed;
end;
$$;

create or replace function public.get_status_viewers(p_status uuid)
returns table (
  viewer_id uuid,
  full_name text,
  username text,
  avatar_path text,
  viewed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_expires timestamptz;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select s.user_id, s.expires_at into v_owner, v_expires
  from public.statuses s where s.id = p_status;
  if not found then
    raise exception using errcode = 'P0001', message = 'STATUS_NOT_FOUND';
  end if;
  if v_owner <> v_uid then
    raise exception using errcode = '42501', message = 'STATUS_FORBIDDEN';
  end if;
  if v_expires <= now() then
    raise exception using errcode = 'P0001', message = 'STATUS_EXPIRED';
  end if;

  return query
  select v.viewer_id, p.full_name, p.username, p.avatar_path, v.viewed_at
  from public.status_views v
  left join public.profiles p on p.user_id = v.viewer_id
  where v.status_id = p_status
  order by v.viewed_at desc, v.viewer_id
  limit 500;
end;
$$;

-- --------------------------------------------------------- reactions
create or replace function public.toggle_status_reaction(
  p_status uuid,
  p_reaction text
)
returns setof public.status_reactions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_existing public.status_reactions;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if p_reaction is null
     or p_reaction not in ('❤️', '😊', '😂', '🔥', '🎉', '👍') then
    raise exception using errcode = 'P0001', message = 'STATUS_INVALID_REACTION';
  end if;
  select s.user_id into v_owner from public.statuses s
  where s.id = p_status and s.expires_at > now();
  if not found then
    raise exception using errcode = 'P0001', message = 'STATUS_NOT_FOUND';
  end if;
  if not public.status_can_view(p_status) then
    raise exception using errcode = 'P0001', message = 'STATUS_NOT_FOUND';
  end if;
  if v_owner = v_uid then
    raise exception using errcode = 'P0001', message = 'STATUS_OWN_REACTION';
  end if;

  select * into v_existing from public.status_reactions r
  where r.status_id = p_status and r.user_id = v_uid;
  if found then
    if v_existing.reaction_type = p_reaction then
      delete from public.status_reactions r where r.id = v_existing.id;
    else
      update public.status_reactions r
         set reaction_type = p_reaction, created_at = now()
       where r.id = v_existing.id;
    end if;
  else
    insert into public.status_reactions (status_id, user_id, reaction_type)
    values (p_status, v_uid, p_reaction)
    on conflict (status_id, user_id) do nothing;
  end if;

  return query
  select r.* from public.status_reactions r
  where r.status_id = p_status
  order by r.created_at, r.id;
end;
$$;

-- --------------------------------------------------------------- delete
create or replace function public.delete_own_status(p_status uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.statuses;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select * into v_row from public.statuses s where s.id = p_status;
  if not found then
    raise exception using errcode = 'P0001', message = 'STATUS_NOT_FOUND';
  end if;
  if v_row.user_id <> v_uid then
    raise exception using errcode = '42501', message = 'STATUS_FORBIDDEN';
  end if;
  if v_row.media_path is not null and not exists (
    select 1 from public.statuses s
    where s.media_path = v_row.media_path and s.id <> v_row.id
  ) then
    delete from storage.objects o
    where o.bucket_id = 'diaspora-status-media' and o.name = v_row.media_path;
  end if;
  delete from public.statuses s where s.id = p_status;
  return true;
end;
$$;

-- --------------------------------------------------------------- replies
create or replace function public.reply_to_status(
  p_status uuid,
  p_content text
)
returns table (
  reply_id uuid,
  conversation_id uuid,
  message_id uuid,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_content text := btrim(coalesce(p_content, ''));
  v_conversation public.conversations;
  v_message public.messages;
  v_reply public.status_replies;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select s.user_id into v_owner from public.statuses s
  where s.id = p_status and s.expires_at > now();
  if not found then
    raise exception using errcode = 'P0001', message = 'STATUS_NOT_FOUND';
  end if;
  if not public.status_can_view(p_status) then
    raise exception using errcode = 'P0001', message = 'STATUS_NOT_FOUND';
  end if;
  if v_owner = v_uid then
    raise exception using errcode = 'P0001', message = 'STATUS_REPLY_OWN';
  end if;
  if char_length(v_content) = 0 then
    raise exception using errcode = 'P0001', message = 'EMPTY_MESSAGE';
  end if;
  if char_length(v_content) > 4000 then
    raise exception using errcode = 'P0001', message = 'MESSAGE_TOO_LONG';
  end if;

  -- Reuse the existing private messaging functions. This creates or reopens
  -- the direct conversation with the status owner and sends the reply there.
  v_conversation := public.start_conversation(v_owner);
  v_message := public.send_message(v_conversation.id, v_content);

  insert into public.status_replies (status_id, sender_id, conversation_id, message_id)
  values (p_status, v_uid, v_conversation.id, v_message.id)
  returning * into v_reply;

  return query
  select v_reply.id, v_conversation.id, v_message.id, v_reply.created_at;
end;
$$;

-- ------------------------------------------------------- expiry cleanup job
-- Deletes expired statuses and their media. A media object is removed only when
-- no other status row references the same path. Called by pg_cron when it is
-- available, and by the backend `statuses:cleanup` script as a fallback.
create or replace function public.cleanup_expired_statuses(p_limit integer default 200)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row record;
  v_deleted integer := 0;
begin
  for v_row in
    select s.id, s.media_path
    from public.statuses s
    where s.expires_at <= now()
    order by s.expires_at
    limit least(greatest(coalesce(p_limit, 200), 1), 1000)
  loop
    if v_row.media_path is not null and not exists (
      select 1 from public.statuses s
      where s.media_path = v_row.media_path and s.id <> v_row.id
    ) then
      delete from storage.objects o
      where o.bucket_id = 'diaspora-status-media' and o.name = v_row.media_path;
    end if;
    delete from public.statuses s where s.id = v_row.id;
    v_deleted := v_deleted + 1;
  end loop;

  -- Also remove old uploads that were never linked to a status (for example a
  -- cancelled editor or a failed publication). Referenced media is never touched.
  delete from storage.objects o
  where o.bucket_id = 'diaspora-status-media'
    and o.created_at < now() - interval '24 hours'
    and not exists (
      select 1 from public.statuses s where s.media_path = o.name
    );

  return v_deleted;
end;
$$;

-- ------------------------------------------------------------ RLS and grants
alter table public.status_privacy_settings enable row level security;
alter table public.status_privacy_allowed_members enable row level security;
alter table public.status_privacy_exclusions enable row level security;
alter table public.statuses enable row level security;
alter table public.status_views enable row level security;
alter table public.status_reactions enable row level security;
alter table public.status_replies enable row level security;

revoke all on table public.status_privacy_settings,
  public.status_privacy_allowed_members, public.status_privacy_exclusions,
  public.statuses, public.status_views, public.status_reactions,
  public.status_replies from public, anon, authenticated;

grant select on table public.statuses to authenticated;
grant select on table public.status_views to authenticated;
grant select on table public.status_reactions to authenticated;
grant select on table public.status_replies to authenticated;

drop policy if exists "statuses: visible active statuses" on public.statuses;
create policy "statuses: visible active statuses"
  on public.statuses for select to authenticated
  using (public.status_can_view(id));

drop policy if exists "status views: own or owner" on public.status_views;
create policy "status views: own or owner"
  on public.status_views for select to authenticated
  using (
    viewer_id = (select auth.uid())
    or exists (
      select 1 from public.statuses s
      where s.id = status_views.status_id
        and s.user_id = (select auth.uid())
    )
  );

drop policy if exists "status reactions: visible status" on public.status_reactions;
create policy "status reactions: visible status"
  on public.status_reactions for select to authenticated
  using (public.status_can_view(status_id));

drop policy if exists "status replies: sender or owner" on public.status_replies;
create policy "status replies: sender or owner"
  on public.status_replies for select to authenticated
  using (
    sender_id = (select auth.uid())
    or exists (
      select 1 from public.statuses s
      where s.id = status_replies.status_id
        and s.user_id = (select auth.uid())
    )
  );

-- Function execution.
revoke all on function public.can_publish_status() from public, anon;
revoke all on function public.status_can_view(uuid) from public, anon;
revoke all on function public.get_my_status_privacy() from public, anon;
revoke all on function public.update_status_privacy(text, uuid[], uuid[]) from public, anon;
revoke all on function public.publish_status(text, text, text, text, bigint, numeric, text, text, jsonb) from public, anon;
revoke all on function public.list_status_feed() from public, anon;
revoke all on function public.get_status_detail(uuid) from public, anon;
revoke all on function public.record_status_view(uuid) from public, anon;
revoke all on function public.get_status_viewers(uuid) from public, anon;
revoke all on function public.toggle_status_reaction(uuid, text) from public, anon;
revoke all on function public.delete_own_status(uuid) from public, anon;
revoke all on function public.reply_to_status(uuid, text) from public, anon;
revoke all on function public.cleanup_expired_statuses(integer) from public, anon, authenticated;

grant execute on function public.can_publish_status() to authenticated;
grant execute on function public.status_can_view(uuid) to authenticated;
grant execute on function public.get_my_status_privacy() to authenticated;
grant execute on function public.update_status_privacy(text, uuid[], uuid[]) to authenticated;
grant execute on function public.publish_status(text, text, text, text, bigint, numeric, text, text, jsonb) to authenticated;
grant execute on function public.list_status_feed() to authenticated;
grant execute on function public.get_status_detail(uuid) to authenticated;
grant execute on function public.record_status_view(uuid) to authenticated;
grant execute on function public.get_status_viewers(uuid) to authenticated;
grant execute on function public.toggle_status_reaction(uuid, text) to authenticated;
grant execute on function public.delete_own_status(uuid) to authenticated;
grant execute on function public.reply_to_status(uuid, text) to authenticated;
grant execute on function public.cleanup_expired_statuses(integer) to service_role;

-- ------------------------------------------------------- private media bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'diaspora-status-media',
  'diaspora-status-media',
  false,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "status media: authorized viewers can read" on storage.objects;
drop policy if exists "status media: owners can upload" on storage.objects;
drop policy if exists "status media: owners can delete orphans" on storage.objects;

create policy "status media: authorized viewers can read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'diaspora-status-media'
    and exists (
      select 1 from public.statuses s
      where s.media_path = storage.objects.name
        and public.status_can_view(s.id)
    )
  );

create policy "status media: owners can upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'diaspora-status-media'
    and storage.objects.name ~
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|mp4|webm|mov)$'
    and split_part(storage.objects.name, '/', 1) = (select auth.uid())::text
    and public.can_publish_status()
  );

-- There is no UPDATE policy: a published or pending media object cannot be
-- replaced from the client. Owners may delete only objects not yet linked to a
-- status (for example after a cancelled or failed publication).
create policy "status media: owners can delete orphans"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'diaspora-status-media'
    and split_part(storage.objects.name, '/', 1) = (select auth.uid())::text
    and not exists (
      select 1 from public.statuses s where s.media_path = storage.objects.name
    )
  );

-- --------------------------------------------------------------- realtime
alter table public.statuses replica identity full;
alter table public.status_reactions replica identity full;
alter table public.status_views replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'statuses'
  ) then
    execute 'alter publication supabase_realtime add table public.statuses';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'status_reactions'
  ) then
    execute 'alter publication supabase_realtime add table public.status_reactions';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'status_views'
  ) then
    execute 'alter publication supabase_realtime add table public.status_views';
  end if;
end
$$;

-- Schedule cleanup every 15 minutes when pg_cron is available. The backend
-- script `statuses:cleanup` can be used when pg_cron is not enabled.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule(
        'diaspora-cleanup-expired-statuses',
        '*/15 * * * *',
        'select public.cleanup_expired_statuses(200)'
      );
    exception when others then
      raise notice 'Could not schedule status cleanup with pg_cron: %', sqlerrm;
    end;
  end if;
end
$$;

-- Verification queries (run after applying):
--   select tablename, rowsecurity from pg_tables
--    where schemaname = 'public'
--      and tablename in ('statuses','status_views','status_reactions','status_replies',
--                        'status_privacy_settings','status_privacy_allowed_members',
--                        'status_privacy_exclusions');
--   select id, public, file_size_limit, allowed_mime_types
--     from storage.buckets where id = 'diaspora-status-media';
--   select jobname, schedule, command from cron.job
--    where jobname = 'diaspora-cleanup-expired-statuses';
