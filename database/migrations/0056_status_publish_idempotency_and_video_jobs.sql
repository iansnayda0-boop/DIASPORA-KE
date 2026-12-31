-- 0056: Status publish idempotency and background video processing jobs.
--
-- Run after 0050, 0051 and 0055. Safe to rerun.
--
-- What it adds:
--   1. statuses.publish_key: an operation id chosen by the client. A retry of
--      the same publish operation (for example after a network timeout)
--      returns the existing status instead of creating a duplicate.
--   2. publish_status(..., p_publish_key uuid): accepts the operation id and
--      is idempotent for the same user and key.
--   3. status_video_jobs: persistent queue for FFmpeg conversion and trimming.
--      Only the backend service role can read or write this table. The
--      frontend uses the authenticated job API, which checks job ownership.
--
-- Rollback (only if required):
--   drop table if exists public.status_video_jobs;
--   drop function if exists public.publish_status(text,text,text,text,bigint,numeric,text,text,jsonb,uuid);
--   drop index if exists public.statuses_user_publish_key_unique;
--   alter table public.statuses drop column if exists publish_key;
--   (then recreate the 0050 version of publish_status if needed)

-- ------------------------------------------------------- publish idempotency
alter table public.statuses
  add column if not exists publish_key uuid;

create unique index if not exists statuses_user_publish_key_unique
  on public.statuses (user_id, publish_key)
  where publish_key is not null;

-- The 0050 function has nine arguments. Replace it with the idempotent
-- version so an RPC call with nine or ten named arguments is unambiguous.
drop function if exists public.publish_status(text, text, text, text, bigint, numeric, text, text, jsonb);

create or replace function public.publish_status(
  p_status_type text,
  p_content text default null,
  p_media_path text default null,
  p_media_mime_type text default null,
  p_media_size_bytes bigint default null,
  p_media_duration_seconds numeric default null,
  p_caption text default null,
  p_background_style text default 'forest',
  p_text_style jsonb default '{}'::jsonb,
  p_publish_key uuid default null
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

  -- A retry of an operation that already succeeded returns that status.
  if p_publish_key is not null then
    select s.* into v_row
    from public.statuses s
    where s.user_id = v_uid and s.publish_key = p_publish_key;
    if found then
      return v_row;
    end if;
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
       or p_media_path !~ ('^' || v_uid::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|jpeg|png|webp|mp4|webm|mov)$') then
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
    if exists (
      select 1 from public.statuses s
      where s.media_path = p_media_path
        and (p_publish_key is null or s.publish_key is distinct from p_publish_key)
    ) then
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

  begin
    insert into public.statuses (
      user_id, status_type, content, media_path, media_mime_type,
      media_size_bytes, media_duration_seconds, caption, background_style,
      text_style, visibility_status, publish_key, created_at, expires_at, updated_at
    )
    values (
      v_uid, p_status_type, v_content, p_media_path, p_media_mime_type,
      p_media_size_bytes, p_media_duration_seconds, v_caption, v_background,
      coalesce(p_text_style, '{}'::jsonb), v_visibility, p_publish_key,
      now(), now() + interval '24 hours', now()
    )
    returning * into v_row;
  exception when unique_violation then
    -- Two identical publish requests raced. Return the winner.
    if p_publish_key is not null then
      select s.* into v_row
      from public.statuses s
      where s.user_id = v_uid and s.publish_key = p_publish_key;
      if found then
        return v_row;
      end if;
    end if;
    raise;
  end;

  return v_row;
end;
$$;

revoke all on function public.publish_status(text, text, text, text, bigint, numeric, text, text, jsonb, uuid) from public, anon;
grant execute on function public.publish_status(text, text, text, text, bigint, numeric, text, text, jsonb, uuid) to authenticated;

-- --------------------------------------------------- background video jobs
create table if not exists public.status_video_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  status text not null default 'queued',
  source_path text not null,
  source_mime_type text,
  source_size_bytes bigint,
  trim_start numeric(8, 3),
  trim_end numeric(8, 3),
  delete_source_after boolean not null default false,
  result_path text,
  result_mime_type text,
  result_size_bytes bigint,
  result_duration_seconds numeric(6, 2),
  result_width integer,
  result_height integer,
  error_code text,
  error_message text,
  progress smallint not null default 0,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '1 hour'),

  constraint status_video_jobs_kind_check check (kind in ('convert', 'trim')),
  constraint status_video_jobs_status_check
    check (status in ('queued', 'processing', 'succeeded', 'failed', 'cancelled')),
  constraint status_video_jobs_progress_check check (progress between 0 and 100),
  constraint status_video_jobs_trim_check check (
    kind <> 'trim'
    or (trim_start is not null and trim_end is not null
      and trim_start >= 0 and trim_end > trim_start)
  ),
  constraint status_video_jobs_source_path_check check (
    source_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|jpeg|png|webp|mp4|webm|mov|mkv|avi|m4v|3gp|ts|flv|wmv)$'
  )
);

create index if not exists status_video_jobs_user_created_idx
  on public.status_video_jobs (user_id, created_at desc);
create index if not exists status_video_jobs_queue_idx
  on public.status_video_jobs (status, created_at)
  where status in ('queued', 'processing');

alter table public.status_video_jobs enable row level security;
revoke all on public.status_video_jobs from public, anon, authenticated;
grant select, insert, update, delete on public.status_video_jobs to service_role;

notify pgrst, 'reload schema';

-- Verification queries (run after applying):
--   select column_name, data_type from information_schema.columns
--    where table_schema = 'public' and table_name = 'statuses'
--      and column_name = 'publish_key';
--   select indexname from pg_indexes where schemaname = 'public'
--      and indexname = 'statuses_user_publish_key_unique';
--   select p.proname, pg_get_function_identity_arguments(p.oid)
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname = 'publish_status';
--   select tablename, rowsecurity from pg_tables
--    where schemaname = 'public' and tablename = 'status_video_jobs';
--   select proname from pg_proc where proname = 'publish_status'
--      and pg_get_function_identity_arguments(oid) like '%p_publish_key%';

-- ------------------------------------------- draft upload formats for jobs
-- Raw source videos (for example MKV or AVI) must be uploaded to a private
-- draft object before the background worker converts them. Extend the bucket
-- MIME list and the owner upload policy; published statuses still accept only
-- JPEG/PNG/WebP photos and MP4/WebM/MOV videos through publish_status().
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'diaspora-status-media',
  'diaspora-status-media',
  false,
  52428800,
  array[
    'image/jpeg', 'image/png', 'image/webp',
    'video/mp4', 'video/webm', 'video/quicktime',
    'video/x-matroska', 'video/x-msvideo', 'video/3gpp', 'video/mp2t',
    'video/x-flv', 'video/x-ms-wmv', 'video/ogg', 'video/mpeg'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "status media: owners can upload" on storage.objects;
create policy "status media: owners can upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'diaspora-status-media'
    and storage.objects.name ~
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|mp4|webm|mov|mkv|avi|m4v|3gp|3g2|ts|mts|m2ts|flv|wmv|ogv|mpg|mpeg)$'
    and split_part(storage.objects.name, '/', 1) = (select auth.uid())::text
    and public.can_publish_status()
  );
