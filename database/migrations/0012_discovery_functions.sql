-- 0012: Discovery support functions.
--
-- The API cannot ask PostgREST for "distinct countries", and a member list must
-- return names from profiles that the viewer may not read directly. These
-- functions exist for those two jobs. They return only what the caller may see.
--
-- Lookup functions run with invoker rights, so the Phase 3 RLS policies on
-- profiles still apply. The two SECURITY DEFINER functions check the caller's
-- membership first.

-- --------------------------------------------- profile filter values

create or replace function public.list_profile_countries()
returns table (country text, member_count bigint)
language sql
stable
as $$
  select p.country_of_residence, count(*)
  from public.profiles p
  where p.discoverable
    and p.profile_visibility in ('PUBLIC', 'MEMBERS')
    and p.country_of_residence is not null
  group by p.country_of_residence
  order by p.country_of_residence;
$$;

create or replace function public.list_profile_cities(p_country text default null)
returns table (city text, country text, member_count bigint)
language sql
stable
as $$
  select p.city_of_residence, p.country_of_residence, count(*)
  from public.profiles p
  where p.discoverable
    and p.profile_visibility in ('PUBLIC', 'MEMBERS')
    and p.city_of_residence is not null
    and (p_country is null or p.country_of_residence = p_country)
  group by p.city_of_residence, p.country_of_residence
  order by p.city_of_residence;
$$;

create or replace function public.list_community_countries()
returns table (country text, community_count bigint)
language sql
stable
as $$
  select c.country, count(*)
  from public.communities c
  where c.visibility = 'PUBLIC'
  group by c.country
  order by c.country;
$$;

create or replace function public.list_community_cities(p_country text default null)
returns table (city text, country text, community_count bigint)
language sql
stable
as $$
  select c.city, c.country, count(*)
  from public.communities c
  where c.visibility = 'PUBLIC'
    and (p_country is null or c.country = p_country)
  group by c.city, c.country
  order by c.city;
$$;

-- --------------------------------------------- community member list

-- p_status: APPROVED for the member list, PENDING for the request queue.
-- Pending requests are visible to owners and organisers only.
create or replace function public.list_community_members(
  p_community uuid,
  p_status public.membership_status default 'APPROVED',
  p_search text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  membership_id uuid,
  user_id uuid,
  role public.membership_role,
  status public.membership_status,
  joined_at timestamptz,
  requested_at timestamptz,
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
  v_visibility public.community_visibility;
  v_role public.membership_role;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
begin
  select c.visibility into v_visibility
  from public.communities c
  where c.id = p_community;

  if not found then
    raise exception using errcode = 'P0002', message = 'COMMUNITY_NOT_FOUND';
  end if;

  v_role := public.community_role(p_community);

  if p_status = 'PENDING' and v_role is null then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  if p_status <> 'PENDING' and v_visibility = 'PRIVATE' and v_role is null then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  return query
    select
      m.id,
      m.user_id,
      m.role,
      m.status,
      m.joined_at,
      m.requested_at,
      p.full_name,
      p.username,
      p.avatar_path,
      p.country_of_residence,
      p.city_of_residence,
      p.occupation
    from public.community_memberships m
    left join public.profiles p on p.user_id = m.user_id
    where m.community_id = p_community
      and m.status = p_status
      and (
        v_search is null
        or p.full_name ilike '%' || v_search || '%'
        or p.username ilike '%' || v_search || '%'
      )
    order by
      case when p_status = 'PENDING' then m.requested_at else m.joined_at end desc nulls last
    limit v_limit
    offset v_offset;
end;
$$;

create or replace function public.community_membership_counts(p_community uuid)
returns table (approved bigint, pending bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.can_manage_community(p_community) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  return query
    select
      count(*) filter (where m.status = 'APPROVED'),
      count(*) filter (where m.status = 'PENDING')
    from public.community_memberships m
    where m.community_id = p_community;
end;
$$;

-- --------------------------------------------- public profile community list

-- A member's approved memberships in PUBLIC communities. Used on the public
-- profile page. Private communities are never returned.
create or replace function public.list_public_community_memberships(p_user uuid)
returns table (
  id uuid,
  name text,
  slug text,
  avatar_path text,
  member_count integer
)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.name, c.slug, c.avatar_path, c.member_count
  from public.community_memberships m
  join public.communities c on c.id = m.community_id
  where m.user_id = p_user
    and m.status = 'APPROVED'
    and c.visibility = 'PUBLIC'
  order by c.name
  limit 12;
$$;

-- ------------------------------------------------------------- privileges

revoke all on function public.list_profile_countries() from public, anon;
revoke all on function public.list_profile_cities(text) from public, anon;
revoke all on function public.list_community_countries() from public, anon;
revoke all on function public.list_community_cities(text) from public, anon;
revoke all on function public.list_community_members(uuid, public.membership_status, text, integer, integer) from public, anon;
revoke all on function public.community_membership_counts(uuid) from public, anon;
revoke all on function public.list_public_community_memberships(uuid) from public, anon;

grant execute on function public.list_profile_countries() to authenticated;
grant execute on function public.list_profile_cities(text) to authenticated;
grant execute on function public.list_community_countries() to authenticated;
grant execute on function public.list_community_cities(text) to authenticated;
grant execute on function public.list_community_members(uuid, public.membership_status, text, integer, integer) to authenticated;
grant execute on function public.community_membership_counts(uuid) to authenticated;
grant execute on function public.list_public_community_memberships(uuid) to authenticated;
