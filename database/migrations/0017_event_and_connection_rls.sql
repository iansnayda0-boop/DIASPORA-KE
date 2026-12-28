-- 0017: Row Level Security and privileges for Phase 5.
--
-- Clients may:
--   * read the events they are allowed to see;
--   * update the editable columns of an event they manage;
--   * read their own RSVP row;
--   * read their own connection rows (both sides of the request).
--
-- Clients may NOT:
--   * insert an event (use create_event, which takes organizer_id from the token);
--   * change status, organizer_id or attendee_count (cancel_event owns status);
--   * read online_meeting_url directly. A column grant leaves it out, so the
--     link is readable only through public.event_meeting_link(), which checks
--     that the caller manages the event or holds a GOING RSVP;
--   * insert or change an RSVP or a connection by hand. The functions in 0014
--     and 0016 are the only paths.

alter table public.events enable row level security;
alter table public.event_attendees enable row level security;
alter table public.event_categories enable row level security;
alter table public.connection_requests enable row level security;

-- ------------------------------------------------------------- privileges

revoke all on public.events from anon;
revoke all on public.event_attendees from anon;
revoke all on public.connection_requests from anon;

-- No online_meeting_url: that column needs public.event_meeting_link().
grant select (
  id, title, description, category, format, visibility, status, organizer_id,
  community_id, start_at, end_at, timezone, country, city, venue_name,
  venue_location, online_platform, joining_instructions, maximum_capacity,
  registration_deadline, poster_path, cover_path, attendee_count, is_full,
  created_at, updated_at, cancelled_at, cancelled_by
) on public.events to authenticated;

-- The columns a manager may change. status and cancelled_at are excluded, so
-- cancellation can only happen through cancel_event().
grant update (
  title, description, category, format, visibility, community_id, start_at,
  end_at, timezone, country, city, venue_name, venue_location, online_platform,
  online_meeting_url, joining_instructions, maximum_capacity,
  registration_deadline, poster_path, cover_path, updated_at
) on public.events to authenticated;

grant select on public.event_attendees to authenticated;
grant select on public.connection_requests to authenticated;
grant select on public.event_categories to anon, authenticated;

-- --------------------------------------------------------- events policies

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

-- No insert, delete or anon policy. Creation goes through create_event();
-- cancellation goes through cancel_event(); deletion is not a Phase 5 feature.

-- A community may only be attached by someone who manages that community. The
-- update policy alone cannot see the new value, so a trigger checks it.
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

-- --------------------------------------------- the private meeting link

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
      where a.event_id = p_event and a.user_id = auth.uid() and a.status = 'GOING'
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

-- ------------------------------------------------------ attendee policies

-- A member reads only their own RSVP row. The attendee list needs
-- public.list_event_attendees(), which checks the manager role.
drop policy if exists "attendees: read own" on public.event_attendees;
create policy "attendees: read own"
  on public.event_attendees for select
  to authenticated
  using (auth.uid() = user_id);

-- ---------------------------------------------------- connection policies

-- Only the two participants see a request. The sender and the recipient get the
-- same read access; every change goes through the functions, which tell the two
-- sides apart.
drop policy if exists "connections: read participants" on public.connection_requests;
create policy "connections: read participants"
  on public.connection_requests for select
  to authenticated
  using (auth.uid() = sender_id or auth.uid() = recipient_id);

-- ---------------------------------------------------- category policies

drop policy if exists "event_categories: readable" on public.event_categories;
create policy "event_categories: readable"
  on public.event_categories for select
  to anon, authenticated
  using (true);
