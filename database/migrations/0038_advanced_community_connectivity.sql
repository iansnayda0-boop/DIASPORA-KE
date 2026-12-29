-- 0038: Advanced community connectivity.
--
-- Additive migration for three connected areas:
--   A. Discovery: profile discovery privacy, languages, skills, location-based
--      discovery, activity timestamp, safe search helpers and suggestion data.
--   B. Notifications: Realtime publication for the existing notifications table.
--   C. Events: registration statuses, waitlists, approval, reminders support,
--      announcements, moderation visibility and event category management.
--
-- Nothing is dropped or reset. Every object is created only when needed, so the
-- migration can be re-run safely. All sensitive writes go through functions
-- that read auth.uid() and check database-resolved permissions.

begin;

-- ============================================================ A. DISCOVERY

alter table public.profiles
  add column if not exists languages text[] not null default '{}',
  add column if not exists skills text[] not null default '{}',
  add column if not exists show_country boolean not null default true,
  add column if not exists show_city boolean not null default true,
  add column if not exists show_interests boolean not null default true,
  add column if not exists show_professional_info boolean not null default true,
  add column if not exists show_activity_status boolean not null default true,
  add column if not exists allow_connection_requests boolean not null default true,
  add column if not exists allow_direct_messages boolean not null default true,
  add column if not exists location_discovery boolean not null default false,
  add column if not exists last_active_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_languages_limit'
  ) then
    alter table public.profiles
      add constraint profiles_languages_limit check (cardinality(languages) <= 10);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_skills_limit'
  ) then
    alter table public.profiles
      add constraint profiles_skills_limit check (cardinality(skills) <= 20);
  end if;
end
$$;

create index if not exists profiles_last_active_idx
  on public.profiles (last_active_at desc nulls last)
  where discoverable and profile_visibility <> 'PRIVATE';

create index if not exists profiles_location_discovery_idx
  on public.profiles (country_of_residence, city_of_residence)
  where discoverable and profile_visibility <> 'PRIVATE' and location_discovery;

-- Updates the caller's activity timestamp. Only the caller's row is touched.
create or replace function public.touch_my_activity()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.profiles
     set last_active_at = now()
   where user_id = auth.uid();
$$;

revoke all on function public.touch_my_activity() from public, anon;
grant execute on function public.touch_my_activity() to authenticated;

-- Public-safe list of verified member ids. Used to show verification badges and
-- to support the "verified members" filter without exposing role rows.
create or replace function public.verified_member_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(distinct ur.user_id), '{}'::uuid[])
  from public.user_roles ur
  join public.roles r on r.id = ur.role_id
  where r.slug = 'verified_member'
    and ur.is_active
    and (ur.expires_at is null or ur.expires_at > now())
    and r.is_active;
$$;

revoke all on function public.verified_member_ids() from public, anon;
grant execute on function public.verified_member_ids() to authenticated;

-- Safe id-only text search across discoverable profiles, including languages
-- and skills. The backend applies the same discoverability rules again.
create or replace function public.discovery_profile_ids(p_term text)
returns uuid[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_term text := btrim(coalesce(p_term, ''));
  v_ids uuid[];
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if v_term = '' then
    return '{}'::uuid[];
  end if;

  select coalesce(array_agg(p.user_id), '{}'::uuid[])
    into v_ids
  from (
    select p.user_id
    from public.profiles p
    where p.user_id <> auth.uid()
      and p.discoverable
      and p.profile_visibility <> 'PRIVATE'
      and not public.hidden_pair(auth.uid(), p.user_id)
      and (
        p.full_name ilike '%' || v_term || '%'
        or p.username ilike '%' || v_term || '%'
        or p.occupation ilike '%' || v_term || '%'
        or p.bio ilike '%' || v_term || '%'
        or p.city_of_residence ilike '%' || v_term || '%'
        or p.country_of_residence ilike '%' || v_term || '%'
        or array_to_string(p.skills, ' ') ilike '%' || v_term || '%'
        or array_to_string(p.languages, ' ') ilike '%' || v_term || '%'
      )
    order by p.user_id
    limit 1000
  ) p;

  return v_ids;
end;
$$;

revoke all on function public.discovery_profile_ids(text) from public, anon;
grant execute on function public.discovery_profile_ids(text) to authenticated;

-- Case-insensitive language filter. Any selected language matches.
create or replace function public.discovery_profile_ids_by_languages(p_languages text[])
returns uuid[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[];
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if p_languages is null or cardinality(p_languages) = 0 then
    return '{}'::uuid[];
  end if;

  select coalesce(array_agg(p.user_id), '{}'::uuid[])
    into v_ids
  from (
    select pr.user_id
    from public.profiles pr
    where pr.user_id <> v_uid
      and pr.discoverable
      and pr.profile_visibility <> 'PRIVATE'
      and not public.hidden_pair(v_uid, pr.user_id)
      and exists (
        select 1
        from unnest(pr.languages) pl
        join unnest(p_languages) ql on lower(btrim(pl)) = lower(btrim(ql))
      )
    order by pr.user_id
    limit 1000
  ) p;

  return v_ids;
end;
$$;

revoke all on function public.discovery_profile_ids_by_languages(text[]) from public, anon;
grant execute on function public.discovery_profile_ids_by_languages(text[]) to authenticated;

-- Languages used by discoverable profiles, for the filter picker.
create or replace function public.list_profile_languages()
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    array_agg(distinct btrim(l) order by btrim(l)),
    '{}'::text[]
  )
  from public.profiles p
  cross join lateral unnest(p.languages) l
  where auth.uid() is not null
    and p.discoverable
    and p.profile_visibility <> 'PRIVATE'
    and btrim(l) <> '';
$$;

revoke all on function public.list_profile_languages() from public, anon;
grant execute on function public.list_profile_languages() to authenticated;

-- Approved member ids of one community, only when the caller may view the
-- community. Powers the community-membership discovery filter.
create or replace function public.community_member_user_ids(p_community uuid)
returns uuid[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_visible boolean;
  v_ids uuid[];
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select exists (
    select 1 from public.communities c
    where c.id = p_community
      and (c.visibility = 'PUBLIC' or public.is_community_member(c.id))
  ) into v_visible;

  if not v_visible then
    return '{}'::uuid[];
  end if;

  select coalesce(array_agg(m.user_id), '{}'::uuid[])
    into v_ids
  from (
    select cm.user_id
    from public.community_memberships cm
    where cm.community_id = p_community
      and cm.status = 'APPROVED'
      and cm.user_id <> v_uid
    order by cm.user_id
    limit 1000
  ) m;

  return v_ids;
end;
$$;

revoke all on function public.community_member_user_ids(uuid) from public, anon;
grant execute on function public.community_member_user_ids(uuid) to authenticated;

-- Members who share at least one approved community with the caller. Used for
-- the "shared communities" recommendation section, with explainable counts.
create or replace function public.discovery_shared_community_members()
returns table (
  user_id uuid,
  shared_communities bigint,
  shared_interests bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  return query
    select
      p.user_id,
      count(distinct cm.community_id) as shared_communities,
      (
        select count(*)
        from public.user_interests ui
        join public.user_interests mi on mi.interest_id = ui.interest_id
        where ui.user_id = p.user_id and mi.user_id = v_uid
      ) as shared_interests
    from public.profiles p
    join public.community_memberships cm
      on cm.user_id = p.user_id and cm.status = 'APPROVED'
    join public.community_memberships mine
      on mine.community_id = cm.community_id
     and mine.user_id = v_uid
     and mine.status = 'APPROVED'
    where p.user_id <> v_uid
      and p.discoverable
      and p.profile_visibility <> 'PRIVATE'
      and not public.hidden_pair(v_uid, p.user_id)
      and not exists (
        select 1 from public.connection_requests r
        where r.status in ('PENDING', 'ACCEPTED')
          and ((r.sender_id = v_uid and r.recipient_id = p.user_id)
            or (r.sender_id = p.user_id and r.recipient_id = v_uid))
      )
    group by p.user_id
    order by shared_communities desc, shared_interests desc, p.user_id
    limit 100;
end;
$$;

revoke all on function public.discovery_shared_community_members() from public, anon;
grant execute on function public.discovery_shared_community_members() to authenticated;

-- Respect the recipient's "allow connection requests" setting. The rest of the
-- lifecycle is unchanged from 0016.
create or replace function public.send_connection_request(p_recipient uuid)
returns public.connection_requests
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_existing public.connection_requests;
  v_result public.connection_requests;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  if p_recipient is null or p_recipient = v_uid then
    raise exception using errcode = 'P0001', message = 'CANNOT_CONNECT_SELF';
  end if;

  select * into v_profile from public.profiles p where p.user_id = p_recipient;
  if not found or not v_profile.discoverable or v_profile.profile_visibility = 'PRIVATE' then
    raise exception using errcode = 'P0001', message = 'RECIPIENT_NOT_AVAILABLE';
  end if;

  if not v_profile.allow_connection_requests then
    raise exception using errcode = 'P0001', message = 'CONNECTION_REQUESTS_CLOSED';
  end if;

  if public.hidden_pair(v_uid, p_recipient) then
    raise exception using errcode = '42501', message = 'BLOCKED';
  end if;

  select * into v_existing
  from public.connection_requests r
  where r.status in ('PENDING', 'ACCEPTED')
    and ((r.sender_id = v_uid and r.recipient_id = p_recipient)
      or (r.sender_id = p_recipient and r.recipient_id = v_uid));

  if found then
    if v_existing.status = 'ACCEPTED' then
      raise exception using errcode = 'P0001', message = 'ALREADY_CONNECTED';
    end if;
    if v_existing.sender_id = v_uid then
      raise exception using errcode = 'P0001', message = 'CONNECTION_ALREADY_REQUESTED';
    end if;
    raise exception using errcode = 'P0001', message = 'INCOMING_REQUEST_EXISTS';
  end if;

  begin
    insert into public.connection_requests (sender_id, recipient_id, status)
    values (v_uid, p_recipient, 'PENDING')
    returning * into v_result;
  exception when unique_violation then
    raise exception using errcode = 'P0001', message = 'CONNECTION_ALREADY_REQUESTED';
  end;

  return v_result;
end;
$$;

revoke all on function public.send_connection_request(uuid) from public, anon;
grant execute on function public.send_connection_request(uuid) to authenticated;

-- ============================================================ B. NOTIFICATIONS

-- Realtime delivery uses the existing notifications table and its RLS:
-- authenticated users only receive rows where user_id = auth.uid().
-- The publication change is guarded because a local database may not have the
-- supabase_realtime publication.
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
end
$$;

-- Speed up the reminder worker and dedupe checks by type for one recipient.
create index if not exists notifications_user_type_idx
  on public.notifications (user_id, type, created_at desc)
  where deleted_at is null;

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

-- ============================================ DIRECT MESSAGE PREFERENCE

-- Keep the existing messaging RPCs but honour profiles.allow_direct_messages.
-- Existing accepted connections can still use an existing conversation.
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
      left join public.profiles peer_profile on peer_profile.user_id = peer.user_id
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
          coalesce(peer_profile.allow_direct_messages, true)
          or exists (
            select 1 from public.connection_requests r
            where r.status = 'ACCEPTED'
              and r.pair_low = least(p_user, peer.user_id)
              and r.pair_high = greatest(p_user, peer.user_id)
          )
        )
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

  select * into v_target from public.profiles p where p.user_id = p_recipient;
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

  if found then
    return v_conversation;
  end if;

  select exists (
    select 1 from public.connection_requests r
    where r.status = 'ACCEPTED'
      and r.pair_low = v_low and r.pair_high = v_high
  ) into v_connected;

  if not public.is_verified_member(p_recipient)
     or (not v_target.discoverable and not v_connected)
     or (not coalesce(v_target.allow_direct_messages, true) and not v_connected) then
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

grant execute on function public.conversation_can_send(uuid, uuid) to authenticated;
grant execute on function public.start_conversation(uuid) to authenticated;

commit;
