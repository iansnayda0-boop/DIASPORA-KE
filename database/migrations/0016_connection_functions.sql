-- 0016: Connection functions (Phase 5, Stage 5.2).
--
-- The whole lifecycle is here:
--   send_connection_request   -> PENDING
--   accept_connection_request -> ACCEPTED   (recipient only)
--   reject_connection_request -> REJECTED   (recipient only)
--   cancel_connection_request -> CANCELLED  (sender only, while PENDING)
--   remove_connection         -> REMOVED    (either participant, while ACCEPTED)
--
-- Every function reads auth.uid() itself and checks the caller's side of the
-- request. A client can never set sender_id, recipient_id or status by hand:
-- there is no insert, update or delete policy on the table.

-- -------------------------------------------------- blocking compatibility

-- Phase 6 adds the blocks table. Until then no pair is hidden. Phase 6 changes
-- only this one function body to:
--   select exists (select 1 from public.blocks b
--                  where (b.blocker_id = p_user_a and b.blocked_id = p_user_b)
--                     or (b.blocker_id = p_user_b and b.blocked_id = p_user_a));
-- Every Phase 5 path that must respect blocking already calls it.
create or replace function public.hidden_pair(p_user_a uuid, p_user_b uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select false;
$$;

-- ------------------------------------------------------------ send a request

create or replace function public.send_connection_request(p_recipient uuid)
returns public.connection_requests
language plpgsql
security definer
set search_path = public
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
    -- A simultaneous request in either direction won the race.
    raise exception using errcode = 'P0001', message = 'CONNECTION_ALREADY_REQUESTED';
  end;

  return v_result;
end;
$$;

-- ------------------------------------------------------- accept or reject

create or replace function public.accept_connection_request(p_request uuid)
returns public.connection_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.connection_requests;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_row from public.connection_requests r where r.id = p_request for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'REQUEST_NOT_FOUND';
  end if;

  if v_row.recipient_id <> v_uid then
    raise exception using errcode = '42501', message = 'NOT_REQUEST_RECIPIENT';
  end if;

  if v_row.status <> 'PENDING' then
    raise exception using errcode = 'P0001', message = 'ALREADY_RESPONDED';
  end if;

  update public.connection_requests r
     set status = 'ACCEPTED',
         responded_at = now(),
         accepted_at = now(),
         updated_at = now()
   where r.id = p_request
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.reject_connection_request(p_request uuid)
returns public.connection_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.connection_requests;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_row from public.connection_requests r where r.id = p_request for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'REQUEST_NOT_FOUND';
  end if;

  if v_row.recipient_id <> v_uid then
    raise exception using errcode = '42501', message = 'NOT_REQUEST_RECIPIENT';
  end if;

  if v_row.status <> 'PENDING' then
    raise exception using errcode = 'P0001', message = 'ALREADY_RESPONDED';
  end if;

  update public.connection_requests r
     set status = 'REJECTED',
         responded_at = now(),
         rejected_at = now(),
         updated_at = now()
   where r.id = p_request
  returning * into v_row;

  return v_row;
end;
$$;

-- ------------------------------------------------------ cancel a request

-- Sender only, and only while the request is still pending.
create or replace function public.cancel_connection_request(p_request uuid)
returns public.connection_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.connection_requests;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_row from public.connection_requests r where r.id = p_request for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'REQUEST_NOT_FOUND';
  end if;

  if v_row.sender_id <> v_uid then
    raise exception using errcode = '42501', message = 'NOT_REQUEST_SENDER';
  end if;

  if v_row.status <> 'PENDING' then
    raise exception using errcode = 'P0001', message = 'ALREADY_RESPONDED';
  end if;

  update public.connection_requests r
     set status = 'CANCELLED',
         cancelled_at = now(),
         updated_at = now()
   where r.id = p_request
  returning * into v_row;

  return v_row;
end;
$$;

-- ----------------------------------------------------- remove a connection

-- Either participant of an accepted connection may end it.
create or replace function public.remove_connection(p_request uuid)
returns public.connection_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.connection_requests;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_row from public.connection_requests r where r.id = p_request for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'REQUEST_NOT_FOUND';
  end if;

  if v_row.sender_id <> v_uid and v_row.recipient_id <> v_uid then
    raise exception using errcode = '42501', message = 'NOT_A_PARTICIPANT';
  end if;

  if v_row.status <> 'ACCEPTED' then
    raise exception using errcode = 'P0001', message = 'NOT_CONNECTED';
  end if;

  update public.connection_requests r
     set status = 'REMOVED',
         removed_at = now(),
         updated_at = now()
   where r.id = p_request
  returning * into v_row;

  return v_row;
end;
$$;

-- ----------------------------------------------------- one pair, for buttons

-- The caller's active relationship with one other member, for a profile button.
create or replace function public.connection_with(p_user uuid)
returns table (
  request_id uuid,
  status public.connection_status,
  direction text
)
language sql
stable
security definer
set search_path = public
as $$
  select r.id, r.status,
         case when r.sender_id = auth.uid() then 'OUTGOING' else 'INCOMING' end
  from public.connection_requests r
  where r.status in ('PENDING', 'ACCEPTED')
    and ((r.sender_id = auth.uid() and r.recipient_id = p_user)
      or (r.recipient_id = auth.uid() and r.sender_id = p_user))
  limit 1;
$$;

-- --------------------------------------------------------- list a mailbox

-- p_box: 'all' (accepted connections, either side), 'received' (pending, to me),
--        'sent' (outgoing, any status).
-- p_status filters further; null means "the natural status for the box".
-- Only the counterpart's public identity fields are returned. Location and
-- occupation are hidden when the counterpart profile is PRIVATE.
create or replace function public.list_connections(
  p_box text default 'all',
  p_status public.connection_status default null,
  p_search text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  request_id uuid,
  direction text,
  status public.connection_status,
  created_at timestamptz,
  responded_at timestamptz,
  accepted_at timestamptz,
  other_user_id uuid,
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
  v_uid uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_status public.connection_status := p_status;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  if p_box not in ('all', 'received', 'sent') then
    raise exception using errcode = '22023', message = 'INVALID_BOX';
  end if;

  if p_box = 'all' and v_status is null then
    v_status := 'ACCEPTED';
  elsif p_box in ('received', 'sent') and v_status is null then
    v_status := 'PENDING';
  end if;

  return query
    select
      r.id,
      case when r.sender_id = v_uid then 'OUTGOING' else 'INCOMING' end,
      r.status,
      r.created_at,
      r.responded_at,
      r.accepted_at,
      p.user_id,
      p.full_name,
      p.username,
      p.avatar_path,
      case when p.profile_visibility = 'PRIVATE' then null else p.country_of_residence end,
      case when p.profile_visibility = 'PRIVATE' then null else p.city_of_residence end,
      case when p.profile_visibility = 'PRIVATE' then null else p.occupation end
    from public.connection_requests r
    join public.profiles p
      on p.user_id = case when r.sender_id = v_uid then r.recipient_id else r.sender_id end
    where r.status = v_status
      and (
        (p_box = 'all' and (r.sender_id = v_uid or r.recipient_id = v_uid))
        or (p_box = 'received' and r.recipient_id = v_uid)
        or (p_box = 'sent' and r.sender_id = v_uid)
      )
      and (
        v_search is null
        or p.full_name ilike '%' || v_search || '%'
        or p.username ilike '%' || v_search || '%'
        or p.country_of_residence ilike '%' || v_search || '%'
        or p.city_of_residence ilike '%' || v_search || '%'
      )
    order by
      case when v_status = 'ACCEPTED' then r.accepted_at else r.created_at end desc nulls last
    limit v_limit
    offset v_offset;
end;
$$;

-- ------------------------------------------------------- suggested connections

-- Explainable suggestions only. The score is the sum of four visible facts:
--   3 points per shared interest
--   2 points per shared approved community
--   2 points for the same city
--   1 point for the same country
-- Nobody with a score of 0 is suggested. Excluded: the caller, hidden or
-- private profiles, and any pair with an active request or connection.
create or replace function public.list_connection_suggestions(
  p_limit integer default 12,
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
  score integer,
  shared_interests bigint,
  shared_communities bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 12), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_me public.profiles;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_me from public.profiles pr where pr.user_id = v_uid;
  if not found then
    return;
  end if;

  return query
    select
      candidate.user_id,
      candidate.full_name,
      candidate.username,
      candidate.avatar_path,
      candidate.country_of_residence,
      candidate.city_of_residence,
      candidate.occupation,
      (
        3 * candidate.shared_interests
        + 2 * candidate.shared_communities
        + case
            when v_me.city_of_residence is not null
              and candidate.city_of_residence = v_me.city_of_residence
            then 2 else 0
          end
        + case
            when v_me.country_of_residence is not null
              and candidate.country_of_residence = v_me.country_of_residence
            then 1 else 0
          end
      )::integer as score,
      candidate.shared_interests,
      candidate.shared_communities
    from (
      select
        p.user_id,
        p.full_name,
        p.username,
        p.avatar_path,
        p.country_of_residence,
        p.city_of_residence,
        p.occupation,
        (
          select count(*)
          from public.user_interests ui
          join public.user_interests mi on mi.interest_id = ui.interest_id
          where ui.user_id = p.user_id and mi.user_id = v_uid
        ) as shared_interests,
        (
          select count(*)
          from public.community_memberships cm
          join public.community_memberships mm
            on mm.community_id = cm.community_id
           and mm.user_id = v_uid
           and mm.status = 'APPROVED'
          where cm.user_id = p.user_id and cm.status = 'APPROVED'
        ) as shared_communities
      from public.profiles p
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
    ) as candidate
    where (
        3 * candidate.shared_interests
        + 2 * candidate.shared_communities
        + case
            when v_me.city_of_residence is not null
              and candidate.city_of_residence = v_me.city_of_residence
            then 2 else 0
          end
        + case
            when v_me.country_of_residence is not null
              and candidate.country_of_residence = v_me.country_of_residence
            then 1 else 0
          end
      ) > 0
    order by score desc, candidate.full_name asc nulls last, candidate.user_id asc
    limit v_limit
    offset v_offset;
end;
$$;

-- ------------------------------------------------------------- privileges

revoke all on function public.hidden_pair(uuid, uuid) from public, anon;
revoke all on function public.send_connection_request(uuid) from public, anon;
revoke all on function public.accept_connection_request(uuid) from public, anon;
revoke all on function public.reject_connection_request(uuid) from public, anon;
revoke all on function public.cancel_connection_request(uuid) from public, anon;
revoke all on function public.remove_connection(uuid) from public, anon;
revoke all on function public.connection_with(uuid) from public, anon;
revoke all on function public.list_connections(text, public.connection_status, text, integer, integer) from public, anon;
revoke all on function public.list_connection_suggestions(integer, integer) from public, anon;

grant execute on function public.hidden_pair(uuid, uuid) to authenticated;
grant execute on function public.send_connection_request(uuid) to authenticated;
grant execute on function public.accept_connection_request(uuid) to authenticated;
grant execute on function public.reject_connection_request(uuid) to authenticated;
grant execute on function public.cancel_connection_request(uuid) to authenticated;
grant execute on function public.remove_connection(uuid) to authenticated;
grant execute on function public.connection_with(uuid) to authenticated;
grant execute on function public.list_connections(text, public.connection_status, text, integer, integer) to authenticated;
grant execute on function public.list_connection_suggestions(integer, integer) to authenticated;
