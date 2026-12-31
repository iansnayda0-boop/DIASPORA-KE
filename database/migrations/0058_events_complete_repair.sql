-- 0058: Complete Events infrastructure repair (consolidated, repeatable).
--
-- Purpose
--   Restores all event tables, columns, constraints, indexes, RPCs, RLS
--   policies, storage buckets and storage policies used by the Diaspora KE
--   Events module. The live error "The event tables are not set up on the
--   server yet" is caused by missing or stale event schema/RPC objects.
--
-- Prerequisites
--   Core Diaspora KE schema (profiles, communities, notifications, RBAC,
--   touch_updated_at, write_audit_event, is_community_member,
--   can_manage_community, rbac_has_permission, is_my_account_suspended) must
--   exist. Those are part of the base migrations before Events.
--
-- Safety
--   * No existing table or row is dropped.
--   * Every object is created or repaired with IF NOT EXISTS / CREATE OR REPLACE.
--   * Existing events, attendees, saved items and announcements are preserved.
--   * RLS stays enabled on every event table.
--   * event_favourites is represented by the existing event_saved_items table;
--     no duplicate favourites table is created.
--   * Event notifications reuse the existing public.notifications table with
--     category EVENTS; no competing notification table is created.
--
-- Sections consolidated from migrations 0013, 0014, 0018, 0038 (events part)
-- and the event parts of 0017/0028, plus additive comments/gallery tables.

-- ------------------------------------------------------------ prerequisites
do $$
declare
  v_table text;
  v_fn text;
  v_tables text[] := array['profiles', 'communities', 'notifications'];
  v_fns text[] := array[
    'public.touch_updated_at()',
    'public.is_community_member(uuid)',
    'public.can_manage_community(uuid)',
    'public.write_audit_event(uuid, text, text, text, jsonb)',
    'public.rbac_has_permission(uuid, text)',
    'public.is_my_account_suspended()'
  ];
begin
  foreach v_table in array v_tables loop
    if to_regclass('public.' || v_table) is null then
      raise exception
        '0058 prerequisite missing: table public.% does not exist. Apply the base Diaspora KE migrations before 0058.',
        v_table;
    end if;
  end loop;
  foreach v_fn in array v_fns loop
    if to_regprocedure(v_fn) is null then
      raise exception
        '0058 prerequisite missing: function % does not exist. Apply the base Diaspora KE migrations before 0058.',
        v_fn;
    end if;
  end loop;
end;
$$;


-- ============================ consolidated 0013 ============================
-- 0013: Event schema (Phase 5, Stage 5.2).
--
-- Adds the event category catalogue, the events table and the attendee table.
-- Nothing here replaces a Phase 3 or Phase 4 table. Every statement is guarded,
-- so the migration can be re-run.
--
-- Visibility model (mirrors Phase 4 communities):
--   PUBLIC     listed in Discover Events, open to every signed-in member.
--   PRIVATE    unlisted. A direct link works for signed-in members.
--   COMMUNITY  only approved members of the linked community may see or join it.
--
-- Status model: PUBLISHED at creation, CANCELLED by the organiser. An event row
-- is never deleted by a normal action, so its history survives.

-- ------------------------------------------------------------------ enums

do $$
begin
  if not exists (select 1 from pg_type where typname = 'event_format') then
    create type public.event_format as enum ('PHYSICAL', 'ONLINE', 'HYBRID');
  end if;

  if not exists (select 1 from pg_type where typname = 'event_visibility') then
    create type public.event_visibility as enum ('PUBLIC', 'PRIVATE', 'COMMUNITY');
  end if;

  if not exists (select 1 from pg_type where typname = 'event_status') then
    create type public.event_status as enum ('PUBLISHED', 'CANCELLED');
  end if;

  if not exists (select 1 from pg_type where typname = 'rsvp_status') then
    create type public.rsvp_status as enum ('GOING', 'CANCELLED');
  end if;
end
$$;

-- ---------------------------------------------------- event categories

-- Categories are controlled data, exactly like community_categories. A free text
-- category would drift, so the events table references this catalogue.
create table if not exists public.event_categories (
  slug text primary key,
  name text not null,
  sort_order integer not null default 0,
  constraint event_categories_slug_format check (slug ~ '^[a-z0-9-]{2,40}$'),
  constraint event_categories_name_length check (char_length(btrim(name)) between 2 and 80)
);

-- ---------------------------------------------------------------- events

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  category text not null references public.event_categories (slug) on delete restrict,
  format public.event_format not null,
  visibility public.event_visibility not null default 'PUBLIC',
  status public.event_status not null default 'PUBLISHED',
  -- The organiser. Taken from auth.uid() inside create_event(), never from a body.
  organizer_id uuid not null references auth.users (id) on delete cascade,
  -- Null for a standalone event.
  community_id uuid references public.communities (id) on delete set null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  -- IANA identifier, for example Africa/Nairobi. Stored next to the UTC instant
  -- so the display time survives a daylight-saving change.
  timezone text not null default 'UTC',
  country text,
  city text,
  venue_name text,
  venue_location text,
  online_platform text,
  online_meeting_url text,
  joining_instructions text,
  -- NULL means unlimited places.
  maximum_capacity integer,
  registration_deadline timestamptz,
  -- Storage object paths inside the private buckets. Never a public URL.
  poster_path text,
  cover_path text,
  -- Derived from the attendee table by a trigger. Never written by a client.
  attendee_count integer not null default 0,
  -- Derived flag so the API can filter "events with places left" in SQL.
  is_full boolean generated always as (
    maximum_capacity is not null and attendee_count >= maximum_capacity
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users (id) on delete set null,

  constraint events_title_length check (char_length(btrim(title)) between 3 and 120),
  constraint events_description_length
    check (char_length(btrim(description)) between 20 and 4000),
  constraint events_time_order check (end_at > start_at),
  constraint events_timezone_format
    check (timezone ~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)*$'),
  constraint events_capacity_positive
    check (maximum_capacity is null or maximum_capacity > 0),
  constraint events_capacity_not_below_attendees
    check (maximum_capacity is null or maximum_capacity >= attendee_count),
  constraint events_registration_deadline_order
    check (registration_deadline is null or registration_deadline <= start_at),
  constraint events_venue_length
    check (venue_name is null or char_length(btrim(venue_name)) between 2 and 120),
  constraint events_venue_location_length
    check (venue_location is null or char_length(btrim(venue_location)) between 2 and 200),
  constraint events_country_length
    check (country is null or char_length(btrim(country)) between 2 and 60),
  constraint events_city_length
    check (city is null or char_length(btrim(city)) between 2 and 80),
  constraint events_meeting_url_length
    check (online_meeting_url is null or char_length(online_meeting_url) between 8 and 500),
  constraint events_platform_length
    check (online_platform is null or char_length(btrim(online_platform)) between 2 and 40),
  constraint events_joining_instructions_length
    check (joining_instructions is null or char_length(joining_instructions) <= 1000),
  -- A physical or hybrid event needs a place.
  constraint events_venue_required
    check (
      format = 'ONLINE'
      or (venue_name is not null and venue_location is not null
          and country is not null and city is not null)
    ),
  -- An online or hybrid event needs a meeting link.
  constraint events_meeting_required
    check (format = 'PHYSICAL' or online_meeting_url is not null),
  -- A community event must name its community.
  constraint events_community_required
    check (visibility <> 'COMMUNITY' or community_id is not null),
  constraint events_cancel_shape
    check ((status = 'CANCELLED') = (cancelled_at is not null)),
  constraint events_attendee_count_positive check (attendee_count >= 0),
  constraint events_poster_path_shape
    check (poster_path is null or poster_path ~ ('^' || id::text || '/[A-Za-z0-9._-]+$')),
  constraint events_cover_path_shape
    check (cover_path is null or cover_path ~ ('^' || id::text || '/[A-Za-z0-9._-]+$'))
);

-- ------------------------------------------------------- event attendees

create table if not exists public.event_attendees (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status public.rsvp_status not null default 'GOING',
  rsvp_at timestamptz not null default now(),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- One row per member per event. A second RSVP updates this row.
  constraint event_attendees_unique unique (event_id, user_id),
  constraint event_attendees_cancel_shape
    check (
      (status = 'CANCELLED' and cancelled_at is not null)
      or (status = 'GOING' and cancelled_at is null)
    )
);

-- --------------------------------------------------------------- indexes

create index if not exists events_start_at_idx on public.events (start_at);
create index if not exists events_status_start_idx on public.events (status, start_at);
create index if not exists events_visibility_idx on public.events (visibility);
create index if not exists events_category_idx on public.events (category);
create index if not exists events_country_idx on public.events (country);
create index if not exists events_city_idx on public.events (city);
create index if not exists events_community_idx on public.events (community_id, start_at);
create index if not exists events_organizer_idx on public.events (organizer_id, start_at);
create index if not exists events_created_at_idx on public.events (created_at desc);

create index if not exists event_attendees_event_idx
  on public.event_attendees (event_id, status);
create index if not exists event_attendees_user_idx
  on public.event_attendees (user_id, status);


-- ============================ consolidated 0014 ============================
-- 0014: Event functions (Phase 5, Stage 5.2).
--
-- Creation, cancellation and RSVP run in SECURITY DEFINER functions so the
-- checks cannot be skipped by a direct REST call. Each function reads
-- auth.uid() itself and re-checks the real permission.
--
-- Capacity is the critical part. rsvp_event() locks the event row with
-- "for update" before it counts GOING rows, so two simultaneous requests are
-- serialised: the second call sees the committed count of the first. The table
-- constraint events_capacity_not_below_attendees is a second safety net.

-- ------------------------------------------------------- permission helpers

-- Can the caller see this event?
--   PUBLIC, PRIVATE  -> any signed-in member (PRIVATE is simply unlisted)
--   COMMUNITY        -> approved members of the community, its managers, the
--                       organiser, and the attendees already going
create or replace function public.event_can_view(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.events e
    where e.id = p_event
      and (
        e.visibility <> 'COMMUNITY'
        or e.organizer_id = auth.uid()
        or (e.community_id is not null and public.is_community_member(e.community_id))
        or exists (
          select 1 from public.event_attendees a
          where a.event_id = e.id and a.user_id = auth.uid() and a.status = 'GOING'
        )
      )
  );
$$;

-- Management is by the organiser, or by a current owner/organiser of the linked
-- community. The community role is read at call time, so a demoted organiser
-- loses access immediately.
create or replace function public.can_manage_event(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.events e
    where e.id = p_event
      and (
        e.organizer_id = auth.uid()
        or (e.community_id is not null and public.can_manage_community(e.community_id))
      )
  );
$$;

-- Storage policies receive the first folder of the object name (the event id).
create or replace function public.can_manage_event_folder(p_folder text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_folder is null
      or p_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then false
    else public.can_manage_event(p_folder::uuid)
  end;
$$;

create or replace function public.can_view_event_folder(p_folder text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_folder is null
      or p_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then false
    else public.event_can_view(p_folder::uuid)
  end;
$$;

-- ------------------------------------------------- attendee count maintenance

create or replace function public.refresh_event_attendee_count(p_event uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.events e
     set attendee_count = (
           select count(*)
           from public.event_attendees a
           where a.event_id = e.id and a.status = 'GOING'
         )
   where e.id = p_event;
$$;

create or replace function public.sync_event_attendee_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_event_attendee_count(old.event_id);
    return old;
  end if;

  perform public.refresh_event_attendee_count(new.event_id);

  if tg_op = 'UPDATE' and new.event_id <> old.event_id then
    perform public.refresh_event_attendee_count(old.event_id);
  end if;

  return new;
end;
$$;

drop trigger if exists event_attendees_sync_count on public.event_attendees;
create trigger event_attendees_sync_count
  after insert or update or delete on public.event_attendees
  for each row
  execute function public.sync_event_attendee_count();

drop trigger if exists event_attendees_touch_updated_at on public.event_attendees;
create trigger event_attendees_touch_updated_at
  before update on public.event_attendees
  for each row
  execute function public.touch_updated_at();

drop trigger if exists events_touch_updated_at on public.events;
create trigger events_touch_updated_at
  before update on public.events
  for each row
  execute function public.touch_updated_at();

-- ------------------------------------------------------------ create an event

create or replace function public.create_event(
  p_title text,
  p_description text,
  p_category text,
  p_format public.event_format,
  p_visibility public.event_visibility,
  p_community uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_timezone text,
  p_country text,
  p_city text,
  p_venue_name text,
  p_venue_location text,
  p_online_platform text,
  p_online_meeting_url text,
  p_joining_instructions text,
  p_maximum_capacity integer,
  p_registration_deadline timestamptz
)
returns public.events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  if p_community is not null then
    if not exists (select 1 from public.communities c where c.id = p_community) then
      raise exception using errcode = 'P0002', message = 'COMMUNITY_NOT_FOUND';
    end if;
    if not public.can_manage_community(p_community) then
      raise exception using errcode = '42501', message = 'FORBIDDEN';
    end if;
  end if;

  -- A community-only event must name its community.
  if p_visibility = 'COMMUNITY' and p_community is null then
    raise exception using errcode = '22023', message = 'COMMUNITY_REQUIRED';
  end if;

  insert into public.events (
    title, description, category, format, visibility, organizer_id, community_id,
    start_at, end_at, timezone, country, city, venue_name, venue_location,
    online_platform, online_meeting_url, joining_instructions, maximum_capacity,
    registration_deadline
  )
  values (
    btrim(p_title), btrim(p_description), p_category, p_format, p_visibility, v_uid,
    p_community, p_start_at, p_end_at, p_timezone,
    nullif(btrim(coalesce(p_country, '')), ''),
    nullif(btrim(coalesce(p_city, '')), ''),
    nullif(btrim(coalesce(p_venue_name, '')), ''),
    nullif(btrim(coalesce(p_venue_location, '')), ''),
    nullif(btrim(coalesce(p_online_platform, '')), ''),
    nullif(btrim(coalesce(p_online_meeting_url, '')), ''),
    nullif(btrim(coalesce(p_joining_instructions, '')), ''),
    p_maximum_capacity, p_registration_deadline
  )
  returning * into v_event;

  return v_event;
end;
$$;

-- ---------------------------------------------------------- cancel an event

-- The row is kept. Attendee rows are kept as history, but no new RSVP is
-- accepted because rsvp_event() refuses a cancelled event.
create or replace function public.cancel_event(p_event uuid)
returns public.events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_event from public.events e where e.id = p_event for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'EVENT_NOT_FOUND';
  end if;

  if not public.can_manage_event(p_event) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  if v_event.status = 'CANCELLED' then
    raise exception using errcode = 'P0001', message = 'ALREADY_CANCELLED';
  end if;

  update public.events e
     set status = 'CANCELLED',
         cancelled_at = now(),
         cancelled_by = v_uid
   where e.id = p_event
  returning * into v_event;

  return v_event;
end;
$$;

-- -------------------------------------------------------------------- RSVP

-- Atomic RSVP. One event row lock serialises the capacity test.
create or replace function public.rsvp_event(p_event uuid)
returns public.event_attendees
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
  v_existing public.event_attendees;
  v_taken integer;
  v_result public.event_attendees;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  -- Lock the event row first. Concurrent RSVPs wait here, then count again.
  select * into v_event from public.events e where e.id = p_event for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'EVENT_NOT_FOUND';
  end if;

  if not public.event_can_view(p_event) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  if v_event.status <> 'PUBLISHED' then
    raise exception using errcode = 'P0001', message = 'EVENT_CANCELLED';
  end if;

  if v_event.start_at <= now() then
    raise exception using errcode = 'P0001', message = 'EVENT_STARTED';
  end if;

  if v_event.registration_deadline is not null and now() > v_event.registration_deadline then
    raise exception using errcode = 'P0001', message = 'REGISTRATION_CLOSED';
  end if;

  select * into v_existing
  from public.event_attendees a
  where a.event_id = p_event and a.user_id = v_uid;

  if found and v_existing.status = 'GOING' then
    raise exception using errcode = 'P0001', message = 'ALREADY_RSVPED';
  end if;

  if v_event.maximum_capacity is not null then
    select count(*) into v_taken
    from public.event_attendees a
    where a.event_id = p_event and a.status = 'GOING';

    if v_taken >= v_event.maximum_capacity then
      raise exception using errcode = 'P0001', message = 'EVENT_FULL';
    end if;
  end if;

  if v_existing.id is not null then
    update public.event_attendees a
       set status = 'GOING',
           rsvp_at = now(),
           cancelled_at = null,
           updated_at = now()
     where a.id = v_existing.id
    returning * into v_result;
  else
    insert into public.event_attendees (event_id, user_id, status, rsvp_at)
    values (p_event, v_uid, 'GOING', now())
    returning * into v_result;
  end if;

  return v_result;
end;
$$;

create or replace function public.cancel_rsvp(p_event uuid)
returns public.event_attendees
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.event_attendees;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_row
  from public.event_attendees a
  where a.event_id = p_event and a.user_id = v_uid
  for update;

  if not found or v_row.status = 'CANCELLED' then
    raise exception using errcode = 'P0002', message = 'NO_ACTIVE_RSVP';
  end if;

  update public.event_attendees a
     set status = 'CANCELLED',
         cancelled_at = now(),
         updated_at = now()
   where a.id = v_row.id
  returning * into v_row;

  return v_row;
end;
$$;

-- -------------------------------------------------------- attendee list

-- Managers only. Another member sees the attendee count, not the identities.
-- The caller's own RSVP row is readable through RLS.
create or replace function public.list_event_attendees(
  p_event uuid,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  status public.rsvp_status,
  rsvp_at timestamptz,
  full_name text,
  username text,
  avatar_path text,
  country text,
  city text,
  occupation text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not exists (select 1 from public.events e where e.id = p_event) then
    raise exception using errcode = 'P0002', message = 'EVENT_NOT_FOUND';
  end if;

  if not public.can_manage_event(p_event) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  return query
    select
      a.user_id,
      a.status,
      a.rsvp_at,
      p.full_name,
      p.username,
      p.avatar_path,
      p.country_of_residence,
      p.city_of_residence,
      p.occupation
    from public.event_attendees a
    left join public.profiles p on p.user_id = a.user_id
    where a.event_id = p_event
    order by a.status, a.rsvp_at
    limit v_limit
    offset v_offset;
end;
$$;

-- ------------------------------------------------------- filter lookups

-- Only listed, published events appear in the filters.
create or replace function public.list_event_countries()
returns table (country text, event_count bigint)
language sql
stable
as $$
  select e.country, count(*)
  from public.events e
  where e.status = 'PUBLISHED'
    and e.visibility = 'PUBLIC'
    and e.country is not null
  group by e.country
  order by e.country;
$$;

create or replace function public.list_event_cities(p_country text default null)
returns table (city text, country text, event_count bigint)
language sql
stable
as $$
  select e.city, e.country, count(*)
  from public.events e
  where e.status = 'PUBLISHED'
    and e.visibility = 'PUBLIC'
    and e.city is not null
    and (p_country is null or e.country = p_country)
  group by e.city, e.country
  order by e.city;
$$;

-- ------------------------------------------------------------- privileges

revoke all on function public.event_can_view(uuid) from public, anon;
revoke all on function public.can_manage_event(uuid) from public, anon;
revoke all on function public.can_manage_event_folder(text) from public, anon;
revoke all on function public.can_view_event_folder(text) from public, anon;
revoke all on function public.create_event(text, text, text, public.event_format, public.event_visibility, uuid, timestamptz, timestamptz, text, text, text, text, text, text, text, text, integer, timestamptz) from public, anon;
revoke all on function public.cancel_event(uuid) from public, anon;
revoke all on function public.rsvp_event(uuid) from public, anon;
revoke all on function public.cancel_rsvp(uuid) from public, anon;
revoke all on function public.list_event_attendees(uuid, integer, integer) from public, anon;
revoke all on function public.list_event_countries() from public, anon;
revoke all on function public.list_event_cities(text) from public, anon;
revoke all on function public.refresh_event_attendee_count(uuid) from public, anon, authenticated;

grant execute on function public.event_can_view(uuid) to authenticated;
grant execute on function public.can_manage_event(uuid) to authenticated;
grant execute on function public.can_manage_event_folder(text) to authenticated;
grant execute on function public.can_view_event_folder(text) to authenticated;
grant execute on function public.create_event(text, text, text, public.event_format, public.event_visibility, uuid, timestamptz, timestamptz, text, text, text, text, text, text, text, text, integer, timestamptz) to authenticated;
grant execute on function public.cancel_event(uuid) to authenticated;
grant execute on function public.rsvp_event(uuid) to authenticated;
grant execute on function public.cancel_rsvp(uuid) to authenticated;
grant execute on function public.list_event_attendees(uuid, integer, integer) to authenticated;
grant execute on function public.list_event_countries() to authenticated;
grant execute on function public.list_event_cities(text) to authenticated;


-- ============================ consolidated 0018 ============================
-- 0018: Private storage buckets for event images.
--
-- Objects live under "<event-id>/<file>". The first folder must be an event the
-- caller may manage for writes, and an event the caller may view for reads.
-- The API stores the path; the database checks the path shape on the row.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('event-posters', 'event-posters', false, 4194304, array['image/jpeg', 'image/png', 'image/webp']),
  ('event-covers', 'event-covers', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ------------------------------------------------------------------ read

drop policy if exists "event images: read visible" on storage.objects;
create policy "event images: read visible"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('event-posters', 'event-covers')
    and public.can_view_event_folder((storage.foldername(name))[1])
  );

-- ---------------------------------------------------------------- insert

drop policy if exists "event images: insert by managers" on storage.objects;
create policy "event images: insert by managers"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('event-posters', 'event-covers')
    and public.can_manage_event_folder((storage.foldername(name))[1])
  );

-- ---------------------------------------------------------------- update

drop policy if exists "event images: update by managers" on storage.objects;
create policy "event images: update by managers"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('event-posters', 'event-covers')
    and public.can_manage_event_folder((storage.foldername(name))[1])
  )
  with check (
    bucket_id in ('event-posters', 'event-covers')
    and public.can_manage_event_folder((storage.foldername(name))[1])
  );

-- ---------------------------------------------------------------- delete

drop policy if exists "event images: delete by managers" on storage.objects;
create policy "event images: delete by managers"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('event-posters', 'event-covers')
    and public.can_manage_event_folder((storage.foldername(name))[1])
  );


-- ============================ consolidated 0038 events ============================
-- ============================================================ C. EVENTS

do $$
begin
  if not exists (select 1 from pg_type where typname = 'event_registration_status') then
    create type public.event_registration_status as enum (
      'PENDING', 'CONFIRMED', 'WAITLISTED', 'CANCELLED', 'REJECTED'
    );
  end if;
end
$$;

alter table public.events
  add column if not exists registration_requires_approval boolean not null default false,
  add column if not exists waitlist_enabled boolean not null default true,
  add column if not exists is_featured boolean not null default false,
  add column if not exists hidden_by_moderation boolean not null default false,
  add column if not exists hidden_at timestamptz,
  add column if not exists hidden_by uuid references auth.users (id) on delete set null,
  add column if not exists hidden_reason text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'events_hidden_shape'
  ) then
    alter table public.events
      add constraint events_hidden_shape
      check (
        (hidden_by_moderation = false and hidden_at is null and hidden_by is null)
        or (hidden_by_moderation = true and hidden_at is not null)
      );
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'events_hidden_reason_length'
  ) then
    alter table public.events
      add constraint events_hidden_reason_length
      check (hidden_reason is null or char_length(hidden_reason) <= 500);
  end if;
end
$$;

alter table public.events
  alter column is_featured set default false;

-- Organisers may change their own event registration settings. The events
-- RLS update policy still restricts the row to the organiser or community
-- manager, and is_featured is reserved for the admin RPC below.
grant update (registration_requires_approval, waitlist_enabled)
  on public.events to authenticated;

-- New event columns need select privileges; 0017 granted column-by-column.
grant select (
  registration_requires_approval, waitlist_enabled, is_featured,
  hidden_by_moderation, hidden_at, hidden_by, hidden_reason
) on public.events to authenticated;

alter table public.event_categories
  add column if not exists is_active boolean not null default true,
  add column if not exists updated_at timestamptz not null default now();

insert into public.event_categories (slug, name, sort_order)
values
  ('kenyan-cultural-festivals', 'Kenyan Cultural Festivals', 10),
  ('professional-networking', 'Professional Networking', 20),
  ('business-conferences', 'Business Conferences', 30),
  ('education-training', 'Education and Training', 40),
  ('faith-gatherings', 'Church and Religious Gatherings', 50),
  ('sports-recreation', 'Sports and Recreation', 60),
  ('community-meetings', 'Community Meetings', 70),
  ('family-social', 'Family and Social Gatherings', 80),
  ('national-celebrations', 'National Celebrations', 90),
  ('online-webinars', 'Online Webinars', 100),
  ('charity-volunteer', 'Charity and Volunteer Activities', 110)
on conflict (slug) do update
set name = excluded.name,
    sort_order = excluded.sort_order,
    updated_at = now();

alter table public.event_attendees
  add column if not exists registration_status public.event_registration_status
    not null default 'CONFIRMED';

update public.event_attendees
   set registration_status = case
     when status = 'GOING' then 'CONFIRMED'::public.event_registration_status
     else 'CANCELLED'::public.event_registration_status
   end
 where registration_status is null
    or (status = 'GOING' and registration_status <> 'CONFIRMED')
    or (status = 'CANCELLED' and registration_status = 'CONFIRMED'
        and cancelled_at is not null);

alter table public.event_attendees
  drop constraint if exists event_attendees_cancel_shape;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'event_attendees_registration_shape'
  ) then
    alter table public.event_attendees
      add constraint event_attendees_registration_shape
      check (
        (registration_status = 'CONFIRMED' and status = 'GOING')
        or (registration_status <> 'CONFIRMED' and status = 'CANCELLED')
      );
  end if;
end
$$;

create index if not exists event_attendees_registration_idx
  on public.event_attendees (event_id, registration_status);

-- Keep the legacy attendee count correct by counting confirmed registrations.
create or replace function public.refresh_event_attendee_count(p_event uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.events e
     set attendee_count = (
           select count(*)
           from public.event_attendees a
           where a.event_id = e.id
             and a.registration_status = 'CONFIRMED'
         )
   where e.id = p_event;
$$;

-- Hidden-by-moderation events are invisible to ordinary members. Managers and
-- moderators can still open them so they can review or restore the event.
create or replace function public.event_can_view(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.events e
    where e.id = p_event
      and (
        not e.hidden_by_moderation
        or e.organizer_id = auth.uid()
        or public.can_manage_event(e.id)
        or public.rbac_has_permission(auth.uid(), 'reports.manage')
      )
      and (
        e.visibility <> 'COMMUNITY'
        or e.organizer_id = auth.uid()
        or (e.community_id is not null and public.is_community_member(e.community_id))
        or exists (
          select 1 from public.event_attendees a
          where a.event_id = e.id and a.user_id = auth.uid()
            and a.registration_status in ('CONFIRMED', 'PENDING', 'WAITLISTED')
        )
      )
  );
$$;

revoke all on function public.event_can_view(uuid) from public, anon;
grant execute on function public.event_can_view(uuid) to authenticated;

-- Create event with registration settings. The old overload is removed so the
-- named-argument RPC call has one clear target.
drop function if exists public.create_event(
  text, text, text, public.event_format, public.event_visibility, uuid,
  timestamptz, timestamptz, text, text, text, text, text, text, text, text,
  integer, timestamptz
);

create or replace function public.create_event(
  p_title text,
  p_description text,
  p_category text,
  p_format public.event_format,
  p_visibility public.event_visibility,
  p_community uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_timezone text,
  p_country text,
  p_city text,
  p_venue_name text,
  p_venue_location text,
  p_online_platform text,
  p_online_meeting_url text,
  p_joining_instructions text,
  p_maximum_capacity integer,
  p_registration_deadline timestamptz,
  p_registration_requires_approval boolean default false,
  p_waitlist_enabled boolean default true
)
returns public.events
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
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

  if not exists (
    select 1 from public.event_categories c
    where c.slug = p_category and c.is_active
  ) then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;

  if p_community is not null then
    if not exists (select 1 from public.communities c where c.id = p_community) then
      raise exception using errcode = 'P0002', message = 'COMMUNITY_NOT_FOUND';
    end if;
    if not public.can_manage_community(p_community) then
      raise exception using errcode = '42501', message = 'FORBIDDEN';
    end if;
  end if;

  if p_visibility = 'COMMUNITY' and p_community is null then
    raise exception using errcode = '22023', message = 'COMMUNITY_REQUIRED';
  end if;

  insert into public.events (
    title, description, category, format, visibility, organizer_id, community_id,
    start_at, end_at, timezone, country, city, venue_name, venue_location,
    online_platform, online_meeting_url, joining_instructions, maximum_capacity,
    registration_deadline, registration_requires_approval, waitlist_enabled
  )
  values (
    btrim(p_title), btrim(p_description), p_category, p_format, p_visibility, v_uid,
    p_community, p_start_at, p_end_at, p_timezone,
    nullif(btrim(coalesce(p_country, '')), ''),
    nullif(btrim(coalesce(p_city, '')), ''),
    nullif(btrim(coalesce(p_venue_name, '')), ''),
    nullif(btrim(coalesce(p_venue_location, '')), ''),
    nullif(btrim(coalesce(p_online_platform, '')), ''),
    nullif(btrim(coalesce(p_online_meeting_url, '')), ''),
    nullif(btrim(coalesce(p_joining_instructions, '')), ''),
    p_maximum_capacity, p_registration_deadline,
    coalesce(p_registration_requires_approval, false),
    coalesce(p_waitlist_enabled, true)
  )
  returning * into v_event;

  return v_event;
end;
$$;

revoke all on function public.create_event(
  text, text, text, public.event_format, public.event_visibility, uuid,
  timestamptz, timestamptz, text, text, text, text, text, text, text, text,
  integer, timestamptz, boolean, boolean
) from public, anon;
grant execute on function public.create_event(
  text, text, text, public.event_format, public.event_visibility, uuid,
  timestamptz, timestamptz, text, text, text, text, text, text, text, text,
  integer, timestamptz, boolean, boolean
) to authenticated;

-- Atomic registration with approval and waitlist support.
create or replace function public.rsvp_event(p_event uuid)
returns public.event_attendees
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
  v_existing public.event_attendees;
  v_taken integer;
  v_next public.event_registration_status;
  v_result public.event_attendees;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_event from public.events e where e.id = p_event for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'EVENT_NOT_FOUND';
  end if;

  if not public.event_can_view(p_event) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  if v_event.hidden_by_moderation then
    raise exception using errcode = 'P0001', message = 'EVENT_UNAVAILABLE';
  end if;

  if v_event.status <> 'PUBLISHED' then
    raise exception using errcode = 'P0001', message = 'EVENT_CANCELLED';
  end if;

  if v_event.start_at <= now() then
    raise exception using errcode = 'P0001', message = 'EVENT_STARTED';
  end if;

  if v_event.registration_deadline is not null and now() > v_event.registration_deadline then
    raise exception using errcode = 'P0001', message = 'REGISTRATION_CLOSED';
  end if;

  select * into v_existing
  from public.event_attendees a
  where a.event_id = p_event and a.user_id = v_uid;

  if found and v_existing.registration_status in ('CONFIRMED', 'PENDING') then
    raise exception using errcode = 'P0001', message = 'ALREADY_RSVPED';
  end if;
  if found and v_existing.registration_status = 'WAITLISTED' then
    raise exception using errcode = 'P0001', message = 'ALREADY_WAITLISTED';
  end if;

  select count(*) into v_taken
  from public.event_attendees a
  where a.event_id = p_event and a.registration_status = 'CONFIRMED';

  if v_event.registration_requires_approval then
    v_next := 'PENDING';
  elsif v_event.maximum_capacity is not null and v_taken >= v_event.maximum_capacity then
    if v_event.waitlist_enabled then
      v_next := 'WAITLISTED';
    else
      raise exception using errcode = 'P0001', message = 'EVENT_FULL';
    end if;
  else
    v_next := 'CONFIRMED';
  end if;

  if v_existing.id is not null then
    update public.event_attendees a
       set registration_status = v_next,
           status = case when v_next = 'CONFIRMED' then 'GOING'::public.rsvp_status
                         else 'CANCELLED'::public.rsvp_status end,
           rsvp_at = now(),
           cancelled_at = case when v_next = 'CANCELLED' then now() else null end,
           updated_at = now()
     where a.id = v_existing.id
    returning * into v_result;
  else
    insert into public.event_attendees (
      event_id, user_id, status, registration_status, rsvp_at
    )
    values (
      p_event, v_uid,
      case when v_next = 'CONFIRMED' then 'GOING'::public.rsvp_status
           else 'CANCELLED'::public.rsvp_status end,
      v_next, now()
    )
    returning * into v_result;
  end if;

  return v_result;
end;
$$;

-- Cancel any active registration. If a confirmed place opens and the event is
-- still published, promote the earliest waitlisted member atomically and put a
-- notification in their in-app inbox (deduplicated by event + user).
create or replace function public.cancel_rsvp(p_event uuid)
returns public.event_attendees
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
  v_row public.event_attendees;
  v_promoted public.event_attendees;
  v_next public.event_registration_status;
  v_taken integer;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_row
  from public.event_attendees a
  where a.event_id = p_event and a.user_id = v_uid
  for update;

  if not found or v_row.registration_status in ('CANCELLED', 'REJECTED') then
    raise exception using errcode = 'P0002', message = 'NO_ACTIVE_RSVP';
  end if;

  update public.event_attendees a
     set registration_status = 'CANCELLED',
         status = 'CANCELLED',
         cancelled_at = now(),
         updated_at = now()
   where a.id = v_row.id
  returning * into v_row;

  select * into v_event from public.events e where e.id = p_event for update;
  if found and v_event.status = 'PUBLISHED' and not v_event.hidden_by_moderation then
    select count(*) into v_taken
    from public.event_attendees a
    where a.event_id = p_event and a.registration_status = 'CONFIRMED';

    if v_event.maximum_capacity is null or v_taken < v_event.maximum_capacity then
      select * into v_promoted
      from public.event_attendees a
      where a.event_id = p_event and a.registration_status = 'WAITLISTED'
      order by a.rsvp_at asc, a.created_at asc
      for update
      limit 1;

      if found then
        v_next := case when v_event.registration_requires_approval
                       then 'PENDING'::public.event_registration_status
                       else 'CONFIRMED'::public.event_registration_status end;
        update public.event_attendees a
           set registration_status = v_next,
               status = case when v_next = 'CONFIRMED' then 'GOING'::public.rsvp_status
                             else 'CANCELLED'::public.rsvp_status end,
               cancelled_at = null,
               rsvp_at = now(),
               updated_at = now()
         where a.id = v_promoted.id
        returning * into v_promoted;

        if v_next = 'CONFIRMED' then
          insert into public.notifications (
            user_id, category, type, title, body, link_path,
            related_entity_type, related_entity_id, dedupe_key
          )
          values (
            v_promoted.user_id,
            'EVENTS',
            'EVENT_WAITLIST_PROMOTED',
            'A place opened for you',
            'Your waitlisted place is now confirmed for ' ||
              left(v_event.title, 120) || '.',
            '/events/' || v_event.id::text,
            'EVENT',
            v_event.id,
            'event_waitlist_promoted:' || v_event.id::text || ':' || v_promoted.user_id::text
          )
          on conflict (user_id, dedupe_key) do nothing;
        end if;
      end if;
    end if;
  end if;

  return v_row;
end;
$$;

revoke all on function public.rsvp_event(uuid) from public, anon;
grant execute on function public.rsvp_event(uuid) to authenticated;
revoke all on function public.cancel_rsvp(uuid) from public, anon;
grant execute on function public.cancel_rsvp(uuid) to authenticated;

-- Organiser approval or rejection of a PENDING registration.
create or replace function public.review_event_registration(
  p_event uuid,
  p_user uuid,
  p_decision text
)
returns public.event_attendees
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
  v_row public.event_attendees;
  v_taken integer;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not public.can_manage_event(p_event) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_decision not in ('APPROVE', 'REJECT') then
    raise exception using errcode = '22023', message = 'INVALID_DECISION';
  end if;

  select * into v_event from public.events e where e.id = p_event for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'EVENT_NOT_FOUND';
  end if;
  if v_event.status <> 'PUBLISHED' then
    raise exception using errcode = 'P0001', message = 'EVENT_CANCELLED';
  end if;

  select * into v_row
  from public.event_attendees a
  where a.event_id = p_event and a.user_id = p_user
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'REGISTRATION_NOT_FOUND';
  end if;
  if v_row.registration_status <> 'PENDING' then
    raise exception using errcode = 'P0001', message = 'REGISTRATION_NOT_PENDING';
  end if;

  if p_decision = 'REJECT' then
    update public.event_attendees a
       set registration_status = 'REJECTED',
           status = 'CANCELLED',
           cancelled_at = now(),
           updated_at = now()
     where a.id = v_row.id
    returning * into v_row;
  else
    select count(*) into v_taken
    from public.event_attendees a
    where a.event_id = p_event and a.registration_status = 'CONFIRMED';
    if v_event.maximum_capacity is not null and v_taken >= v_event.maximum_capacity then
      raise exception using errcode = 'P0001', message = 'EVENT_FULL';
    end if;
    update public.event_attendees a
       set registration_status = 'CONFIRMED',
           status = 'GOING',
           cancelled_at = null,
           updated_at = now()
     where a.id = v_row.id
    returning * into v_row;
  end if;

  return v_row;
end;
$$;

revoke all on function public.review_event_registration(uuid, uuid, text) from public, anon;
grant execute on function public.review_event_registration(uuid, uuid, text) to authenticated;

-- Attendee list now carries the full registration status.
drop function if exists public.list_event_attendees(uuid, integer, integer);
create function public.list_event_attendees(
  p_event uuid,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  status public.rsvp_status,
  registration_status public.event_registration_status,
  rsvp_at timestamptz,
  full_name text,
  username text,
  avatar_path text,
  country text,
  city text,
  occupation text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not exists (select 1 from public.events e where e.id = p_event) then
    raise exception using errcode = 'P0002', message = 'EVENT_NOT_FOUND';
  end if;
  if not public.can_manage_event(p_event) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  return query
    select
      a.user_id,
      a.status,
      a.registration_status,
      a.rsvp_at,
      p.full_name,
      p.username,
      p.avatar_path,
      p.country_of_residence,
      p.city_of_residence,
      p.occupation
    from public.event_attendees a
    left join public.profiles p on p.user_id = a.user_id
    where a.event_id = p_event
    order by a.rsvp_at asc
    limit v_limit
    offset v_offset;
end;
$$;

revoke all on function public.list_event_attendees(uuid, integer, integer) from public, anon;
grant execute on function public.list_event_attendees(uuid, integer, integer) to authenticated;

-- ================================================= SAVED EVENTS

create table if not exists public.event_saved_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create index if not exists event_saved_items_event_idx
  on public.event_saved_items (event_id);

alter table public.event_saved_items enable row level security;
revoke all on public.event_saved_items from anon, authenticated;
grant select, insert, delete on public.event_saved_items to authenticated;

drop policy if exists "event saved items: own select" on public.event_saved_items;
create policy "event saved items: own select"
  on public.event_saved_items for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "event saved items: own insert" on public.event_saved_items;
create policy "event saved items: own insert"
  on public.event_saved_items for insert to authenticated
  with check (user_id = auth.uid() and public.event_can_view(event_id));

drop policy if exists "event saved items: own delete" on public.event_saved_items;
create policy "event saved items: own delete"
  on public.event_saved_items for delete to authenticated
  using (user_id = auth.uid());

-- ================================================= EVENT ANNOUNCEMENTS

create table if not exists public.event_announcements (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  constraint event_announcements_title_length
    check (char_length(btrim(title)) between 3 and 120),
  constraint event_announcements_body_length
    check (char_length(btrim(body)) between 3 and 2000)
);

create index if not exists event_announcements_event_idx
  on public.event_announcements (event_id, created_at desc);

alter table public.event_announcements enable row level security;
revoke all on public.event_announcements from anon, authenticated;
grant select on public.event_announcements to authenticated;

drop policy if exists "event announcements: visible to managers and attendees" on public.event_announcements;
create policy "event announcements: visible to managers and attendees"
  on public.event_announcements for select
  to authenticated
  using (
    public.can_manage_event(event_id)
    or exists (
      select 1 from public.event_attendees a
      where a.event_id = event_announcements.event_id
        and a.user_id = auth.uid()
        and a.registration_status = 'CONFIRMED'
    )
  );

create or replace function public.create_event_announcement(
  p_event uuid,
  p_title text,
  p_body text
)
returns public.event_announcements
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.event_announcements;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not public.can_manage_event(p_event) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_title is null or char_length(btrim(p_title)) not between 3 and 120 then
    raise exception using errcode = '22023', message = 'INVALID_ANNOUNCEMENT';
  end if;
  if p_body is null or char_length(btrim(p_body)) not between 3 and 2000 then
    raise exception using errcode = '22023', message = 'INVALID_ANNOUNCEMENT';
  end if;

  insert into public.event_announcements (event_id, author_id, title, body)
  values (p_event, v_uid, btrim(p_title), btrim(p_body))
  returning * into v_row;

  perform public.write_audit_event(
    v_uid, 'EVENT_ANNOUNCEMENT', 'EVENT', p_event::text,
    jsonb_build_object('announcement_id', v_row.id)
  );

  return v_row;
end;
$$;

revoke all on function public.create_event_announcement(uuid, text, text) from public, anon;
grant execute on function public.create_event_announcement(uuid, text, text) to authenticated;

-- ================================================= EVENT MODERATION

create or replace function public.moderation_set_event_hidden(
  p_event uuid,
  p_hidden boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_uid is null or not public.rbac_has_permission(v_uid, 'reports.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if char_length(v_reason) not between 3 and 500 then
    raise exception using errcode = '22023', message = 'REASON_REQUIRED';
  end if;

  select * into v_event from public.events e where e.id = p_event for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'EVENT_NOT_FOUND';
  end if;

  if p_hidden then
    update public.events e
       set hidden_by_moderation = true,
           hidden_at = now(),
           hidden_by = v_uid,
           hidden_reason = v_reason
     where e.id = p_event
    returning * into v_event;
  else
    update public.events e
       set hidden_by_moderation = false,
           hidden_at = null,
           hidden_by = null,
           hidden_reason = null
     where e.id = p_event
    returning * into v_event;
  end if;

  perform public.write_audit_event(
    v_uid,
    case when p_hidden then 'EVENT_HIDDEN' else 'EVENT_RESTORED' end,
    'EVENT',
    p_event::text,
    jsonb_build_object('reason', v_reason)
  );

  return jsonb_build_object(
    'eventId', v_event.id,
    'hidden', v_event.hidden_by_moderation,
    'hiddenAt', v_event.hidden_at,
    'reason', v_event.hidden_reason
  );
end;
$$;

revoke all on function public.moderation_set_event_hidden(uuid, boolean, text) from public, anon;
grant execute on function public.moderation_set_event_hidden(uuid, boolean, text) to authenticated;

-- ================================================= EVENT CATEGORY ADMIN

insert into public.permissions (slug, display_name, description, module)
values (
  'events.manage',
  'Manage event categories',
  'Create, edit and deactivate global event categories.',
  'events'
)
on conflict (slug) do update
set display_name = excluded.display_name,
    description = excluded.description,
    module = excluded.module;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.slug = 'events.manage'
where r.slug in ('admin')
on conflict do nothing;

create or replace function public.admin_event_categories()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'events.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  return jsonb_build_object(
    'categories',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'slug', c.slug,
          'name', c.name,
          'sortOrder', c.sort_order,
          'isActive', c.is_active,
          'eventCount', (select count(*) from public.events e where e.category = c.slug)
        )
        order by c.sort_order, c.name
      )
      from public.event_categories c
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_save_event_category(
  p_slug text,
  p_name text,
  p_sort_order integer,
  p_is_active boolean,
  p_create boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_row public.event_categories;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'events.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if v_slug !~ '^[a-z0-9-]{2,40}$' or char_length(v_name) not between 2 and 80 then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;

  if coalesce(p_create, false) then
    insert into public.event_categories (slug, name, sort_order, is_active)
    values (v_slug, v_name, coalesce(p_sort_order, 100), coalesce(p_is_active, true))
    on conflict (slug) do nothing
    returning * into v_row;
    if not found then
      raise exception using errcode = 'P0001', message = 'CATEGORY_EXISTS';
    end if;
    perform public.write_audit_event(
      v_actor, 'EVENT_CATEGORY_CREATED', 'EVENT_CATEGORY', v_row.slug,
      jsonb_build_object('name', v_row.name)
    );
  else
    update public.event_categories c
       set name = v_name,
           sort_order = coalesce(p_sort_order, c.sort_order),
           is_active = coalesce(p_is_active, c.is_active),
           updated_at = now()
     where c.slug = v_slug
    returning * into v_row;
    if not found then
      raise exception using errcode = 'P0002', message = 'CATEGORY_NOT_FOUND';
    end if;
    perform public.write_audit_event(
      v_actor, 'EVENT_CATEGORY_UPDATED', 'EVENT_CATEGORY', v_row.slug,
      jsonb_build_object('name', v_row.name, 'is_active', v_row.is_active)
    );
  end if;

  return jsonb_build_object(
    'slug', v_row.slug,
    'name', v_row.name,
    'sortOrder', v_row.sort_order,
    'isActive', v_row.is_active
  );
end;
$$;

create or replace function public.admin_set_event_featured(
  p_event uuid,
  p_featured boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_event public.events;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'events.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  update public.events e
     set is_featured = coalesce(p_featured, false)
   where e.id = p_event
  returning * into v_event;
  if not found then
    raise exception using errcode = 'P0002', message = 'EVENT_NOT_FOUND';
  end if;
  perform public.write_audit_event(
    v_actor, 'EVENT_FEATURED_CHANGED', 'EVENT', p_event::text,
    jsonb_build_object('is_featured', v_event.is_featured)
  );
  return jsonb_build_object('eventId', v_event.id, 'isFeatured', v_event.is_featured);
end;
$$;

revoke all on function public.admin_set_event_featured(uuid, boolean) from public, anon;
grant execute on function public.admin_set_event_featured(uuid, boolean) to authenticated;

revoke all on function public.admin_event_categories() from public, anon;
grant execute on function public.admin_event_categories() to authenticated;
revoke all on function public.admin_save_event_category(text, text, integer, boolean, boolean) from public, anon;
grant execute on function public.admin_save_event_category(text, text, integer, boolean, boolean) to authenticated;
-- ============================================================================
-- 0058 event RLS, grants, comments/gallery tables and verification.
-- ============================================================================

-- ------------------------------------------------ existing event RLS/grants
alter table public.events enable row level security;
alter table public.event_attendees enable row level security;
alter table public.event_categories enable row level security;

revoke all on public.events from anon;
revoke all on public.event_attendees from anon;
revoke all on public.event_categories from anon;

-- online_meeting_url is intentionally excluded: use event_meeting_link().
grant select (
  id, title, description, category, format, visibility, status, organizer_id,
  community_id, start_at, end_at, timezone, country, city, venue_name,
  venue_location, online_platform, joining_instructions, maximum_capacity,
  registration_deadline, poster_path, cover_path, attendee_count, is_full,
  created_at, updated_at, cancelled_at, cancelled_by,
  registration_requires_approval, waitlist_enabled, is_featured,
  hidden_by_moderation, hidden_at, hidden_by, hidden_reason
) on public.events to authenticated;

grant update (
  title, description, category, format, visibility, community_id, start_at,
  end_at, timezone, country, city, venue_name, venue_location, online_platform,
  online_meeting_url, joining_instructions, maximum_capacity,
  registration_deadline, poster_path, cover_path, updated_at,
  registration_requires_approval, waitlist_enabled
) on public.events to authenticated;

grant select on public.event_attendees to authenticated;
grant select on public.event_categories to anon, authenticated;

drop policy if exists "events: read visible" on public.events;
create policy "events: read visible"
  on public.events for select
  to authenticated
  using (public.event_can_view(id));

drop policy if exists "events: update by managers" on public.events;
create policy "events: update by managers"
  on public.events for update
  to authenticated
  using (public.can_manage_event(id))
  with check (public.can_manage_event(id));

drop policy if exists "attendees: read own" on public.event_attendees;
create policy "attendees: read own"
  on public.event_attendees for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "event_categories: readable" on public.event_categories;
create policy "event_categories: readable"
  on public.event_categories for select
  to anon, authenticated
  using (true);

-- Restrictive policies from 0028: suspended accounts cannot browse events.
drop policy if exists "events: suspended read restriction" on public.events;
create policy "events: suspended read restriction"
  on public.events as restrictive for select to authenticated
  using (not public.is_my_account_suspended() or organizer_id = auth.uid());

drop policy if exists "event attendees: suspended read restriction" on public.event_attendees;
create policy "event attendees: suspended read restriction"
  on public.event_attendees as restrictive for select to authenticated
  using (not public.is_my_account_suspended() or user_id = auth.uid());

-- Community attachment guard and private meeting link (from 0017).
create or replace function public.events_guard_community_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.community_id is distinct from old.community_id
     and new.community_id is not null
     and not public.can_manage_community(new.community_id) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  if new.visibility = 'COMMUNITY' and new.community_id is null then
    raise exception using errcode = '22023', message = 'COMMUNITY_REQUIRED';
  end if;

  return new;
end;
$$;

drop trigger if exists events_guard_community_change on public.events;
create trigger events_guard_community_change
  before update on public.events
  for each row
  execute function public.events_guard_community_change();

create or replace function public.event_meeting_link(p_event uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_link text;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  if not public.event_can_view(p_event) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  if not (
    public.can_manage_event(p_event)
    or exists (
      select 1 from public.event_attendees a
      where a.event_id = p_event and a.user_id = auth.uid()
        and a.registration_status = 'CONFIRMED'
    )
  ) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  select e.online_meeting_url into v_link from public.events e where e.id = p_event;
  return v_link;
end;
$$;

revoke all on function public.event_meeting_link(uuid) from public, anon;
grant execute on function public.event_meeting_link(uuid) to authenticated;

-- ------------------------------------------------ event gallery images table
create table if not exists public.event_images (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  storage_path text not null,
  image_type text not null default 'GALLERY'
    check (image_type in ('COVER', 'POSTER', 'GALLERY')),
  uploaded_by uuid not null references auth.users (id) on delete cascade,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (event_id, storage_path)
);

create index if not exists event_images_event_idx
  on public.event_images (event_id, display_order, created_at);

alter table public.event_images enable row level security;
revoke all on public.event_images from anon;
revoke all on public.event_images from authenticated;
grant select, insert, update, delete on public.event_images to authenticated;

drop policy if exists "event images: visible with event" on public.event_images;
create policy "event images: visible with event"
  on public.event_images for select to authenticated
  using (public.event_can_view(event_id));

drop policy if exists "event images: managers insert" on public.event_images;
create policy "event images: managers insert"
  on public.event_images for insert to authenticated
  with check (uploaded_by = auth.uid() and public.can_manage_event(event_id));

drop policy if exists "event images: managers update" on public.event_images;
create policy "event images: managers update"
  on public.event_images for update to authenticated
  using (public.can_manage_event(event_id))
  with check (public.can_manage_event(event_id));

drop policy if exists "event images: managers delete" on public.event_images;
create policy "event images: managers delete"
  on public.event_images for delete to authenticated
  using (public.can_manage_event(event_id));

-- ------------------------------------------------------ event comments table
create table if not exists public.event_comments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  content text not null,
  parent_id uuid references public.event_comments (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint event_comments_content_length
    check (char_length(btrim(content)) between 1 and 2000)
);

create index if not exists event_comments_event_idx
  on public.event_comments (event_id, created_at asc)
  where deleted_at is null;
create index if not exists event_comments_user_idx
  on public.event_comments (user_id, created_at desc);

alter table public.event_comments enable row level security;
revoke all on public.event_comments from anon;
revoke all on public.event_comments from authenticated;
grant select, insert, update on public.event_comments to authenticated;

drop policy if exists "event comments: visible with event" on public.event_comments;
create policy "event comments: visible with event"
  on public.event_comments for select to authenticated
  using (public.event_can_view(event_id));

drop policy if exists "event comments: own insert" on public.event_comments;
create policy "event comments: own insert"
  on public.event_comments for insert to authenticated
  with check (
    user_id = auth.uid()
    and deleted_at is null
    and public.event_can_view(event_id)
  );

drop policy if exists "event comments: own update" on public.event_comments;
create policy "event comments: own update"
  on public.event_comments for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop trigger if exists event_comments_touch_updated_at on public.event_comments;
create trigger event_comments_touch_updated_at
  before update on public.event_comments
  for each row
  execute function public.touch_updated_at();

-- Event comment RPCs. Deleted comments are soft-deleted and never returned.
create or replace function public.add_event_comment(
  p_event uuid,
  p_content text,
  p_parent uuid default null
)
returns public.event_comments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.event_comments;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not public.event_can_view(p_event) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_content is null or char_length(btrim(p_content)) not between 1 and 2000 then
    raise exception using errcode = '22023', message = 'INVALID_COMMENT';
  end if;
  if p_parent is not null and not exists (
    select 1 from public.event_comments c
    where c.id = p_parent and c.event_id = p_event and c.deleted_at is null
  ) then
    raise exception using errcode = '22023', message = 'INVALID_COMMENT_PARENT';
  end if;

  insert into public.event_comments (event_id, user_id, content, parent_id)
  values (p_event, v_uid, btrim(p_content), p_parent)
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.delete_event_comment(p_comment uuid)
returns public.event_comments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.event_comments;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  select * into v_row from public.event_comments c where c.id = p_comment for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'COMMENT_NOT_FOUND';
  end if;
  if v_row.user_id <> v_uid and not public.can_manage_event(v_row.event_id) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  update public.event_comments c
     set deleted_at = coalesce(c.deleted_at, now()), updated_at = now()
   where c.id = p_comment
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.list_event_comments(
  p_event uuid,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id uuid,
  event_id uuid,
  user_id uuid,
  content text,
  parent_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  full_name text,
  username text,
  avatar_path text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not public.event_can_view(p_event) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  return query
    select c.id, c.event_id, c.user_id, c.content, c.parent_id,
           c.created_at, c.updated_at, p.full_name, p.username, p.avatar_path
    from public.event_comments c
    left join public.profiles p on p.user_id = c.user_id
    where c.event_id = p_event and c.deleted_at is null
    order by c.created_at asc, c.id
    limit v_limit offset v_offset;
end;
$$;

revoke all on function public.add_event_comment(uuid, text, uuid) from public, anon;
revoke all on function public.delete_event_comment(uuid) from public, anon;
revoke all on function public.list_event_comments(uuid, integer, integer) from public, anon;
grant execute on function public.add_event_comment(uuid, text, uuid) to authenticated;
grant execute on function public.delete_event_comment(uuid) to authenticated;
grant execute on function public.list_event_comments(uuid, integer, integer) to authenticated;

-- ------------------------------------------------ RPC grants (idempotent)
do $$
declare
  v_signature text;
  v_signatures text[] := array[
    'public.event_can_view(uuid)',
    'public.can_manage_event(uuid)',
    'public.can_manage_event_folder(text)',
    'public.can_view_event_folder(text)',
    'public.create_event(text, text, text, public.event_format, public.event_visibility, uuid, timestamptz, timestamptz, text, text, text, text, text, text, text, text, integer, timestamptz, boolean, boolean)',
    'public.cancel_event(uuid)',
    'public.rsvp_event(uuid)',
    'public.cancel_rsvp(uuid)',
    'public.review_event_registration(uuid, uuid, text)',
    'public.list_event_attendees(uuid, integer, integer)',
    'public.list_event_countries()',
    'public.list_event_cities(text)',
    'public.create_event_announcement(uuid, text, text)',
    'public.event_meeting_link(uuid)',
    'public.moderation_set_event_hidden(uuid, boolean, text)',
    'public.admin_event_categories()',
    'public.admin_save_event_category(text, text, integer, boolean, boolean)',
    'public.admin_set_event_featured(uuid, boolean)',
    'public.add_event_comment(uuid, text, uuid)',
    'public.delete_event_comment(uuid)',
    'public.list_event_comments(uuid, integer, integer)'
  ];
begin
  foreach v_signature in array v_signatures loop
    if to_regprocedure(v_signature) is null then
      raise exception
        '0058 prerequisite missing: required event function % does not exist.',
        v_signature;
    end if;
    execute format('revoke all on function %s from public, anon', v_signature);
    execute format('grant execute on function %s to authenticated', v_signature);
  end loop;
end;
$$;

-- ------------------------------------------------ notifications publication
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'notifications'
     ) then
    execute 'alter publication supabase_realtime add table public.notifications';
  end if;
end;
$$;

-- --------------------------------------------------------- verification
do $$
declare
  v_table text;
  v_required_tables text[] := array[
    'event_categories', 'events', 'event_attendees', 'event_saved_items',
    'event_announcements', 'event_images', 'event_comments'
  ];
  v_required_columns text[] := array[
    'events:registration_requires_approval',
    'events:waitlist_enabled',
    'events:is_featured',
    'events:hidden_by_moderation',
    'event_attendees:registration_status',
    'event_categories:is_active'
  ];
begin
  foreach v_table in array v_required_tables loop
    if to_regclass('public.' || v_table) is null then
      raise exception '0058 verification failed: missing table public.%', v_table;
    end if;
  end loop;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'events'
      and column_name = 'registration_requires_approval'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'event_attendees'
      and column_name = 'registration_status'
  ) then
    raise exception '0058 verification failed: event schema columns are incomplete';
  end if;

  if not exists (
    select 1 from storage.buckets where id in ('event-posters', 'event-covers')
    group by true having count(*) = 2
  ) then
    raise exception '0058 verification failed: event storage buckets are missing';
  end if;

  if exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('events', 'event_attendees', 'event_categories',
                        'event_saved_items', 'event_announcements',
                        'event_images', 'event_comments')
      and c.relrowsecurity = false
  ) then
    raise exception '0058 verification failed: RLS is not enabled on all event tables';
  end if;
end;
$$;

notify pgrst, 'reload schema';

-- Optional verification queries for the SQL Editor:
--
-- select p.proname, pg_get_function_identity_arguments(p.oid) as args,
--        has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.proname like '%event%'
-- order by p.proname, args;
--
-- select id, name, public, file_size_limit, allowed_mime_types
-- from storage.buckets where id in ('event-posters', 'event-covers');
--
-- select slug, name, is_active from public.event_categories order by sort_order;
