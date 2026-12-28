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
