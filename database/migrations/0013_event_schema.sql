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
