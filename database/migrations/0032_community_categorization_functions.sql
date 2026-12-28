-- 0032: Functions for community categorization, invites, discovery, related
-- communities, recommendations and administrative taxonomy management.
--
-- Every mutating function reads auth.uid() itself and checks the caller's real
-- role or database permission. No function trusts a role sent by the client.
-- The migration is safe to re-run: functions use create or replace and the two
-- discovery lookup functions are dropped and recreated because their return
-- type changes.

-- ----------------------------------------------------------- tag normalizer

create or replace function public.normalize_community_tag(p_value text)
returns text
language sql
immutable
as $$
  select trim(both '-' from regexp_replace(lower(btrim(coalesce(p_value, ''))), '[^a-z0-9]+', '-', 'g'));
$$;

-- ------------------------------------- category/subcategory consistency guard

create or replace function public.enforce_community_subcategory_category()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_category_slug text;
  v_subcategory_category uuid;
begin
  select c.category into v_category_slug
  from public.communities c
  where c.id = new.community_id;

  select s.category_id into v_subcategory_category
  from public.community_subcategories s
  where s.id = new.subcategory_id;

  if v_category_slug is null or v_subcategory_category is null
     or v_subcategory_category <> (
       select cat.id from public.community_categories cat where cat.slug = v_category_slug
     ) then
    raise exception using errcode = '22023', message = 'INVALID_SUBCATEGORY';
  end if;
  return new;
end;
$$;

drop trigger if exists community_subcategory_links_guard on public.community_subcategory_links;
create trigger community_subcategory_links_guard
  before insert or update on public.community_subcategory_links
  for each row
  execute function public.enforce_community_subcategory_category();

create or replace function public.enforce_community_category_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.category is distinct from old.category then
    if exists (
      select 1
      from public.community_subcategory_links l
      join public.community_subcategories s on s.id = l.subcategory_id
      join public.community_categories cat on cat.id = s.category_id
      where l.community_id = new.id
        and cat.slug <> new.category
    ) then
      raise exception using errcode = '22023', message = 'INVALID_SUBCATEGORY';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists communities_category_change_guard on public.communities;
create trigger communities_category_change_guard
  before update of category on public.communities
  for each row
  execute function public.enforce_community_category_change();

-- --------------------------------------------- internal taxonomy application

-- Not granted to clients. Callers are the checked functions below.
create or replace function public.apply_community_taxonomy(
  p_community uuid,
  p_category_slug text,
  p_subcategory_ids uuid[],
  p_audience_ids uuid[],
  p_tags text[],
  p_actor uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_category_id uuid;
  v_sub_ids uuid[];
  v_audience_ids uuid[];
  v_tag_slugs text[] := '{}';
  v_raw text;
  v_norm text;
  v_tag_id uuid;
  v_subcategory_id uuid;
  v_audience_id uuid;
begin
  select c.id into v_category_id
  from public.community_categories c
  where c.slug = p_category_slug;
  if v_category_id is null then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;

  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_sub_ids
  from unnest(coalesce(p_subcategory_ids, '{}'::uuid[])) as x;
  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_audience_ids
  from unnest(coalesce(p_audience_ids, '{}'::uuid[])) as x;

  if cardinality(v_sub_ids) > 30 then
    raise exception using errcode = '22023', message = 'INVALID_SUBCATEGORY';
  end if;
  if cardinality(v_sub_ids) > 0 and (
    select count(*)
    from public.community_subcategories s
    where s.id = any(v_sub_ids)
      and s.category_id = v_category_id
      and s.is_active
  ) <> cardinality(v_sub_ids) then
    raise exception using errcode = '22023', message = 'INVALID_SUBCATEGORY';
  end if;

  if cardinality(v_audience_ids) > 20 then
    raise exception using errcode = '22023', message = 'INVALID_AUDIENCE';
  end if;
  if cardinality(v_audience_ids) > 0 and (
    select count(*)
    from public.community_audiences a
    where a.id = any(v_audience_ids)
      and a.is_active
  ) <> cardinality(v_audience_ids) then
    raise exception using errcode = '22023', message = 'INVALID_AUDIENCE';
  end if;

  if p_tags is not null then
    foreach v_raw in array p_tags loop
      v_norm := public.normalize_community_tag(v_raw);
      if char_length(v_norm) < 2 or char_length(v_norm) > 30 then
        raise exception using errcode = '22023', message = 'INVALID_TAG';
      end if;
      if not (v_norm = any(v_tag_slugs)) then
        v_tag_slugs := array_append(v_tag_slugs, v_norm);
      end if;
    end loop;
  end if;
  if cardinality(v_tag_slugs) > 10 then
    raise exception using errcode = '22023', message = 'INVALID_TAG';
  end if;

  -- Replace the links. Subcategory links are removed before the category
  -- change so the consistency trigger sees a clean state.
  delete from public.community_subcategory_links l where l.community_id = p_community;
  delete from public.community_audience_links l where l.community_id = p_community;
  delete from public.community_tag_links l where l.community_id = p_community;

  update public.communities c
  set category = p_category_slug
  where c.id = p_community;

  foreach v_subcategory_id in array v_sub_ids loop
    insert into public.community_subcategory_links (community_id, subcategory_id)
    values (p_community, v_subcategory_id)
    on conflict do nothing;
  end loop;

  foreach v_audience_id in array v_audience_ids loop
    insert into public.community_audience_links (community_id, audience_id)
    values (p_community, v_audience_id)
    on conflict do nothing;
  end loop;

  foreach v_norm in array v_tag_slugs loop
    insert into public.community_tags (slug, name, created_by)
    values (v_norm, v_norm, p_actor)
    on conflict (slug) do update set slug = excluded.slug
    returning id into v_tag_id;

    insert into public.community_tag_links (community_id, tag_id)
    values (p_community, v_tag_id)
    on conflict do nothing;
  end loop;
end;
$$;

revoke all on function public.apply_community_taxonomy(uuid, text, uuid[], uuid[], text[], uuid) from public, anon, authenticated;

-- --------------------------------------------------------- create community

create or replace function public.create_community_categorized(
  p_name text,
  p_description text,
  p_country text,
  p_country_code text,
  p_city text,
  p_category text,
  p_visibility public.community_visibility,
  p_join_policy public.community_join_policy,
  p_audience_description text default null,
  p_guidelines text default null,
  p_subcategory_ids uuid[] default '{}'::uuid[],
  p_audience_ids uuid[] default '{}'::uuid[],
  p_tags text[] default '{}'::text[]
)
returns public.communities
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_base text;
  v_slug text;
  v_attempt integer := 0;
  v_community public.communities;
  v_country text := nullif(btrim(coalesce(p_country, '')), '');
  v_country_code text := nullif(upper(btrim(coalesce(p_country_code, ''))), '');
  v_city text := nullif(btrim(coalesce(p_city, '')), '');
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  if not exists (
    select 1 from public.community_categories c
    where c.slug = p_category and c.is_active
  ) then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;

  if v_country is null then
    if v_country_code is not null or v_city is not null then
      raise exception using errcode = '22023', message = 'INVALID_LOCATION';
    end if;
  else
    if v_country_code is not null and v_country_code !~ '^[A-Z]{2}$' then
      raise exception using errcode = '22023', message = 'INVALID_LOCATION';
    end if;
    if v_city is not null and char_length(v_city) > 80 then
      raise exception using errcode = '22023', message = 'INVALID_LOCATION';
    end if;
  end if;

  v_base := left(coalesce(nullif(public.slugify(p_name), ''), 'community'), 60);
  v_slug := v_base;

  while exists (select 1 from public.communities c where c.slug = v_slug) loop
    v_attempt := v_attempt + 1;
    if v_attempt > 50 then
      raise exception using errcode = 'P0001', message = 'SLUG_TAKEN';
    end if;
    v_slug := v_base || '-' || v_attempt::text;
  end loop;

  insert into public.communities (
    name, slug, description, country, country_code, city, category,
    visibility, join_policy, created_by, audience_description, guidelines
  )
  values (
    btrim(p_name), v_slug, btrim(p_description), v_country, v_country_code, v_city,
    p_category, p_visibility, p_join_policy, v_uid,
    nullif(btrim(coalesce(p_audience_description, '')), ''),
    nullif(btrim(coalesce(p_guidelines, '')), '')
  )
  returning * into v_community;

  insert into public.community_memberships (
    community_id, user_id, role, status, approved_at, approved_by, joined_at
  )
  values (v_community.id, v_uid, 'OWNER', 'APPROVED', now(), v_uid, now());

  perform public.apply_community_taxonomy(
    v_community.id, p_category, p_subcategory_ids, p_audience_ids, p_tags, v_uid
  );

  select * into v_community from public.communities c where c.id = v_community.id;
  return v_community;
end;
$$;

-- --------------------------------------------------------- update taxonomy

create or replace function public.update_community_taxonomy(
  p_community uuid,
  p_category text,
  p_subcategory_ids uuid[],
  p_audience_ids uuid[],
  p_tags text[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_current text;
  v_new text := nullif(btrim(coalesce(p_category, '')), '');
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not public.can_manage_community(p_community) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  select c.category into v_current
  from public.communities c
  where c.id = p_community
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'COMMUNITY_NOT_FOUND';
  end if;

  if v_new is null then
    v_new := v_current;
  end if;

  if v_new <> v_current and not exists (
    select 1 from public.community_categories c
    where c.slug = v_new and c.is_active
  ) then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;

  perform public.apply_community_taxonomy(
    p_community, v_new, p_subcategory_ids, p_audience_ids, p_tags, v_uid
  );

  update public.communities c
  set updated_at = now()
  where c.id = p_community;
end;
$$;

-- ---------------------------------------------------------- join community

create or replace function public.join_community(p_community uuid)
returns public.community_memberships
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_community public.communities;
  v_existing public.community_memberships;
  v_has_existing boolean := false;
  v_status public.membership_status;
  v_result public.community_memberships;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_community from public.communities c where c.id = p_community;
  if not found then
    raise exception using errcode = 'P0002', message = 'COMMUNITY_NOT_FOUND';
  end if;

  if v_community.join_policy = 'INVITE_ONLY' then
    raise exception using errcode = 'P0001', message = 'INVITE_ONLY';
  end if;

  select * into v_existing
  from public.community_memberships m
  where m.community_id = p_community and m.user_id = v_uid;
  v_has_existing := found;

  if v_has_existing then
    if v_existing.status = 'APPROVED' then
      raise exception using errcode = 'P0001', message = 'ALREADY_MEMBER';
    end if;
    if v_existing.status = 'PENDING' then
      raise exception using errcode = 'P0001', message = 'ALREADY_REQUESTED';
    end if;
  end if;

  v_status := case
    when v_community.join_policy = 'OPEN' then 'APPROVED'::public.membership_status
    else 'PENDING'::public.membership_status
  end;

  if v_has_existing then
    update public.community_memberships m
       set role = 'MEMBER',
           status = v_status,
           requested_at = now(),
           approved_at = case when v_status = 'APPROVED' then now() end,
           approved_by = case when v_status = 'APPROVED' then v_uid end,
           joined_at = case when v_status = 'APPROVED' then now() end,
           updated_at = now()
     where m.id = v_existing.id
    returning * into v_result;
  else
    insert into public.community_memberships (
      community_id, user_id, role, status, approved_at, approved_by, joined_at
    )
    values (
      p_community,
      v_uid,
      'MEMBER',
      v_status,
      case when v_status = 'APPROVED' then now() end,
      case when v_status = 'APPROVED' then v_uid end,
      case when v_status = 'APPROVED' then now() end
    )
    returning * into v_result;
  end if;

  return v_result;
end;
$$;

-- ------------------------------------------------------- invite-only flow

create or replace function public.invite_community_member(
  p_community uuid,
  p_username text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_target uuid;
  v_target_username text;
  v_invitation public.community_invitations;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not public.can_manage_community(p_community) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if char_length(v_username) < 3 then
    raise exception using errcode = '22023', message = 'INVALID_USERNAME';
  end if;
  if not exists (select 1 from public.communities c where c.id = p_community) then
    raise exception using errcode = 'P0002', message = 'COMMUNITY_NOT_FOUND';
  end if;

  select p.user_id, p.username into v_target, v_target_username
  from public.profiles p
  where lower(p.username) = v_username
  limit 1;
  if v_target is null then
    raise exception using errcode = 'P0002', message = 'USER_NOT_FOUND';
  end if;

  if exists (
    select 1 from public.community_memberships m
    where m.community_id = p_community
      and m.user_id = v_target
      and m.status = 'APPROVED'
  ) then
    raise exception using errcode = 'P0001', message = 'ALREADY_MEMBER';
  end if;

  insert into public.community_invitations (community_id, invited_user_id, invited_by)
  values (p_community, v_target, v_uid)
  on conflict (community_id, invited_user_id) do update
  set status = 'PENDING',
      invited_by = v_uid,
      created_at = now(),
      responded_at = null
  returning * into v_invitation;

  perform public.write_audit_event(
    v_uid,
    'COMMUNITY_INVITATION_SENT',
    'COMMUNITY',
    p_community::text,
    jsonb_build_object('invited_user_id', v_target, 'username', v_target_username)
  );

  return jsonb_build_object(
    'invitationId', v_invitation.id,
    'userId', v_target,
    'username', v_target_username,
    'status', v_invitation.status
  );
end;
$$;

create or replace function public.accept_community_invitation(p_community uuid)
returns public.community_memberships
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_invitation public.community_invitations;
  v_existing public.community_memberships;
  v_result public.community_memberships;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_invitation
  from public.community_invitations i
  where i.community_id = p_community
    and i.invited_user_id = v_uid
    and i.status = 'PENDING'
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'INVITATION_NOT_FOUND';
  end if;

  if not exists (select 1 from public.communities c where c.id = p_community) then
    raise exception using errcode = 'P0002', message = 'COMMUNITY_NOT_FOUND';
  end if;

  select * into v_existing
  from public.community_memberships m
  where m.community_id = p_community and m.user_id = v_uid;
  if found and v_existing.status = 'APPROVED' then
    raise exception using errcode = 'P0001', message = 'ALREADY_MEMBER';
  end if;

  if found then
    update public.community_memberships m
       set role = 'MEMBER',
           status = 'APPROVED',
           approved_at = now(),
           approved_by = v_invitation.invited_by,
           joined_at = now(),
           updated_at = now()
     where m.id = v_existing.id
    returning * into v_result;
  else
    insert into public.community_memberships (
      community_id, user_id, role, status, approved_at, approved_by, joined_at
    )
    values (
      p_community, v_uid, 'MEMBER', 'APPROVED', now(), v_invitation.invited_by, now()
    )
    returning * into v_result;
  end if;

  update public.community_invitations i
  set status = 'ACCEPTED', responded_at = now()
  where i.id = v_invitation.id;

  return v_result;
end;
$$;

create or replace function public.decline_community_invitation(p_community uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  update public.community_invitations i
  set status = 'DECLINED', responded_at = now()
  where i.community_id = p_community
    and i.invited_user_id = v_uid
    and i.status = 'PENDING';
  if not found then
    raise exception using errcode = 'P0002', message = 'INVITATION_NOT_FOUND';
  end if;
end;
$$;

create or replace function public.list_community_invitations(p_community uuid)
returns table (
  id uuid,
  user_id uuid,
  username text,
  full_name text,
  avatar_path text,
  status text,
  created_at timestamptz,
  responded_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if not public.can_manage_community(p_community) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  return query
  select i.id, i.invited_user_id, p.username, p.full_name, p.avatar_path,
         i.status, i.created_at, i.responded_at
  from public.community_invitations i
  left join public.profiles p on p.user_id = i.invited_user_id
  where i.community_id = p_community
  order by i.created_at desc
  limit 100;
end;
$$;

-- ----------------------------------------------------- discovery functions

drop function if exists public.list_community_countries();
create function public.list_community_countries()
returns table (country text, country_code text, community_count bigint)
language sql
stable
as $$
  select c.country, c.country_code, count(*)
  from public.communities c
  where c.visibility = 'PUBLIC'
    and c.country is not null
  group by c.country, c.country_code
  order by c.country;
$$;

drop function if exists public.list_community_cities(text);
create function public.list_community_cities(p_country text default null)
returns table (city text, country text, country_code text, community_count bigint)
language sql
stable
as $$
  select c.city, c.country, c.country_code, count(*)
  from public.communities c
  where c.visibility = 'PUBLIC'
    and c.city is not null
    and (
      p_country is null
      or c.country = p_country
      or c.country_code = upper(p_country)
    )
  group by c.city, c.country, c.country_code
  order by c.city;
$$;

revoke all on function public.list_community_countries() from public, anon;
revoke all on function public.list_community_cities(text) from public, anon;
grant execute on function public.list_community_countries() to authenticated;
grant execute on function public.list_community_cities(text) to authenticated;

create or replace function public.search_communities(
  p_term text default null,
  p_category text default null,
  p_subcategory uuid default null,
  p_country text default null,
  p_country_code text default null,
  p_city text default null,
  p_audience uuid default null,
  p_tag text default null,
  p_visibility text default 'PUBLIC',
  p_join_policy text default null,
  p_sort text default 'recent',
  p_global boolean default null,
  p_offset integer default 0,
  p_limit integer default 12
)
returns table (
  id uuid,
  name text,
  slug text,
  description text,
  country text,
  city text,
  country_code text,
  category text,
  visibility public.community_visibility,
  join_policy public.community_join_policy,
  avatar_path text,
  cover_path text,
  created_by uuid,
  member_count integer,
  audience_description text,
  guidelines text,
  created_at timestamptz,
  updated_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_term text := nullif(btrim(coalesce(p_term, '')), '');
  v_tag text := public.normalize_community_tag(p_tag);
  v_visibility text := upper(coalesce(p_visibility, 'PUBLIC'));
  v_sort text := lower(coalesce(p_sort, 'recent'));
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_limit integer := least(greatest(coalesce(p_limit, 12), 1), 50);
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if public.is_account_suspended(v_uid) then
    return;
  end if;
  if v_visibility not in ('PUBLIC', 'PRIVATE', 'ALL') then
    raise exception using errcode = '22023', message = 'INVALID_SORT';
  end if;

  return query
  select
    c.id, c.name, c.slug, c.description, c.country, c.city, c.country_code,
    c.category, c.visibility, c.join_policy, c.avatar_path, c.cover_path,
    c.created_by, c.member_count, c.audience_description, c.guidelines,
    c.created_at, c.updated_at,
    count(*) over () as total_count
  from public.communities c
  where (
      case v_visibility
        when 'PUBLIC' then c.visibility = 'PUBLIC'
        when 'PRIVATE' then c.visibility = 'PRIVATE' and public.is_community_member(c.id)
        else c.visibility = 'PUBLIC' or public.is_community_member(c.id)
      end
    )
    and (p_category is null or c.category = p_category)
    and (p_join_policy is null or c.join_policy::text = p_join_policy)
    and (p_country is null or c.country = p_country or c.country_code = upper(p_country))
    and (p_country_code is null or c.country_code = upper(p_country_code))
    and (p_city is null or c.city = p_city)
    and (p_global is null or (p_global and c.country is null) or (not p_global and c.country is not null))
    and (p_subcategory is null or exists (
      select 1 from public.community_subcategory_links sl
      where sl.community_id = c.id and sl.subcategory_id = p_subcategory
    ))
    and (p_audience is null or exists (
      select 1 from public.community_audience_links al
      where al.community_id = c.id and al.audience_id = p_audience
    ))
    and (v_tag = '' or exists (
      select 1 from public.community_tag_links tl
      join public.community_tags t on t.id = tl.tag_id
      where tl.community_id = c.id and t.slug = v_tag
    ))
    and (v_term is null or (
      c.name ilike '%' || v_term || '%'
      or c.description ilike '%' || v_term || '%'
      or coalesce(c.country, '') ilike '%' || v_term || '%'
      or coalesce(c.city, '') ilike '%' || v_term || '%'
      or exists (
        select 1 from public.community_tag_links tl
        join public.community_tags t on t.id = tl.tag_id
        where tl.community_id = c.id and t.slug ilike '%' || lower(v_term) || '%'
      )
    ))
  order by
    case when v_sort = 'popular' then c.member_count end desc nulls last,
    case when v_sort = 'name' then lower(c.name) end asc nulls last,
    case when v_sort = 'recent' then c.created_at end desc nulls last,
    c.name asc
  limit v_limit offset v_offset;
end;
$$;

create or replace function public.related_communities(
  p_community uuid,
  p_limit integer default 6
)
returns setof public.communities
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 6), 1), 12);
  v_source public.communities;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if public.is_account_suspended(v_uid) then
    return;
  end if;

  select * into v_source from public.communities c where c.id = p_community;
  if not found then
    raise exception using errcode = 'P0002', message = 'COMMUNITY_NOT_FOUND';
  end if;
  if v_source.visibility = 'PRIVATE' and not public.is_community_member(p_community) then
    return;
  end if;

  return query
  select c.*
  from public.communities c
  where c.id <> p_community
    and (
      c.visibility = 'PUBLIC'
      or public.is_community_member(c.id)
    )
  order by (
    case when c.category = v_source.category then 2 else 0 end
    + (
      select count(*)
      from public.community_subcategory_links mine
      join public.community_subcategory_links theirs
        on theirs.subcategory_id = mine.subcategory_id
      where mine.community_id = p_community
        and theirs.community_id = c.id
    )
    + (
      select count(*)
      from public.community_audience_links mine
      join public.community_audience_links theirs
        on theirs.audience_id = mine.audience_id
      where mine.community_id = p_community
        and theirs.community_id = c.id
    )
    + (
      select count(*)
      from public.community_tag_links mine
      join public.community_tag_links theirs
        on theirs.tag_id = mine.tag_id
      where mine.community_id = p_community
        and theirs.community_id = c.id
    )
  ) desc,
  c.member_count desc,
  c.created_at desc
  limit v_limit;
end;
$$;

create or replace function public.recommended_communities(p_limit integer default 6)
returns setof public.communities
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 6), 1), 12);
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if public.is_account_suspended(v_uid) then
    return;
  end if;

  return query
  select c.*
  from public.communities c
  where c.visibility = 'PUBLIC'
    and not exists (
      select 1 from public.community_memberships m
      where m.community_id = c.id
        and m.user_id = v_uid
        and m.status = 'APPROVED'
    )
  order by (
    select count(*) * 3
    from public.user_interests ui
    join public.interests i on i.id = ui.interest_id
    join public.community_interest_map map on map.interest_slug = i.slug
    where ui.user_id = v_uid
      and map.category_slug = c.category
  ) + case when c.member_count > 0 then 1 else 0 end desc,
  c.member_count desc,
  c.created_at desc
  limit v_limit;
end;
$$;

-- ------------------------------------------------- administrative taxonomy

create or replace function public.admin_community_taxonomy()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'communities.categories') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  return jsonb_build_object(
    'categories',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'slug', c.slug,
          'name', c.name,
          'description', c.description,
          'icon', c.icon,
          'sortOrder', c.sort_order,
          'isActive', c.is_active,
          'createdAt', c.created_at,
          'updatedAt', c.updated_at,
          'communityCount', (
            select count(*) from public.communities cm where cm.category = c.slug
          ),
          'subcategories', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', s.id,
                'categoryId', s.category_id,
                'name', s.name,
                'slug', s.slug,
                'description', s.description,
                'sortOrder', s.sort_order,
                'isActive', s.is_active,
                'communityCount', (
                  select count(*) from public.community_subcategory_links l
                  where l.subcategory_id = s.id
                )
              )
              order by s.sort_order, s.name
            )
            from public.community_subcategories s
            where s.category_id = c.id
          ), '[]'::jsonb)
        )
        order by c.sort_order, c.name
      )
      from public.community_categories c
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_save_community_category(
  p_slug text,
  p_name text,
  p_description text,
  p_icon text,
  p_sort_order integer,
  p_is_active boolean,
  p_create boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_category public.community_categories;
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_description text := btrim(coalesce(p_description, ''));
  v_icon text := btrim(coalesce(p_icon, ''));
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'communities.categories') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if v_slug !~ '^[a-z0-9-]{2,40}$' then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;
  if char_length(v_name) not between 2 and 80 then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;
  if char_length(v_description) > 400 then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;
  if v_icon = '' or char_length(v_icon) > 40 then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;

  if coalesce(p_create, false) then
    insert into public.community_categories (
      slug, name, description, icon, sort_order, is_active
    )
    values (
      v_slug, v_name, v_description, v_icon,
      coalesce(p_sort_order, 100), coalesce(p_is_active, true)
    )
    on conflict (slug) do nothing
    returning * into v_category;
    if not found then
      raise exception using errcode = 'P0001', message = 'CATEGORY_EXISTS';
    end if;
    perform public.write_audit_event(
      v_actor, 'COMMUNITY_CATEGORY_CREATED', 'COMMUNITY_CATEGORY', v_category.slug,
      jsonb_build_object('name', v_category.name)
    );
  else
    update public.community_categories c
    set name = v_name,
        description = v_description,
        icon = v_icon,
        sort_order = coalesce(p_sort_order, c.sort_order),
        is_active = coalesce(p_is_active, c.is_active),
        updated_at = now()
    where c.slug = v_slug
    returning * into v_category;
    if not found then
      raise exception using errcode = 'P0002', message = 'CATEGORY_NOT_FOUND';
    end if;
    perform public.write_audit_event(
      v_actor, 'COMMUNITY_CATEGORY_UPDATED', 'COMMUNITY_CATEGORY', v_category.slug,
      jsonb_build_object('name', v_category.name, 'is_active', v_category.is_active)
    );
  end if;

  return jsonb_build_object(
    'id', v_category.id,
    'slug', v_category.slug,
    'name', v_category.name,
    'description', v_category.description,
    'icon', v_category.icon,
    'sortOrder', v_category.sort_order,
    'isActive', v_category.is_active
  );
end;
$$;

create or replace function public.admin_save_community_subcategory(
  p_id uuid,
  p_category_slug text,
  p_name text,
  p_slug text,
  p_description text,
  p_sort_order integer,
  p_is_active boolean,
  p_create boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_subcategory public.community_subcategories;
  v_category_id uuid;
  v_name text := btrim(coalesce(p_name, ''));
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_description text := btrim(coalesce(p_description, ''));
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'communities.categories') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if v_name is null or char_length(v_name) not between 2 and 80 then
    raise exception using errcode = '22023', message = 'INVALID_SUBCATEGORY';
  end if;
  if v_slug !~ '^[a-z0-9-]{2,50}$' then
    raise exception using errcode = '22023', message = 'INVALID_SUBCATEGORY';
  end if;
  if char_length(v_description) > 400 then
    raise exception using errcode = '22023', message = 'INVALID_SUBCATEGORY';
  end if;

  if coalesce(p_create, false) then
    select c.id into v_category_id
    from public.community_categories c
    where c.slug = p_category_slug;
    if v_category_id is null then
      raise exception using errcode = 'P0002', message = 'CATEGORY_NOT_FOUND';
    end if;

    insert into public.community_subcategories (
      category_id, name, slug, description, sort_order, is_active
    )
    values (
      v_category_id, v_name, v_slug, v_description,
      coalesce(p_sort_order, 100), coalesce(p_is_active, true)
    )
    on conflict (category_id, slug) do nothing
    returning * into v_subcategory;
    if not found then
      raise exception using errcode = 'P0001', message = 'SUBCATEGORY_EXISTS';
    end if;
    perform public.write_audit_event(
      v_actor, 'COMMUNITY_SUBCATEGORY_CREATED', 'COMMUNITY_SUBCATEGORY', v_subcategory.id::text,
      jsonb_build_object('category', p_category_slug, 'slug', v_subcategory.slug)
    );
  else
    update public.community_subcategories s
    set name = v_name,
        slug = v_slug,
        description = v_description,
        sort_order = coalesce(p_sort_order, s.sort_order),
        is_active = coalesce(p_is_active, s.is_active),
        updated_at = now()
    where s.id = p_id
    returning * into v_subcategory;
    if not found then
      raise exception using errcode = 'P0002', message = 'SUBCATEGORY_NOT_FOUND';
    end if;
    perform public.write_audit_event(
      v_actor, 'COMMUNITY_SUBCATEGORY_UPDATED', 'COMMUNITY_SUBCATEGORY', v_subcategory.id::text,
      jsonb_build_object('slug', v_subcategory.slug, 'is_active', v_subcategory.is_active)
    );
  end if;

  return jsonb_build_object(
    'id', v_subcategory.id,
    'categoryId', v_subcategory.category_id,
    'name', v_subcategory.name,
    'slug', v_subcategory.slug,
    'description', v_subcategory.description,
    'sortOrder', v_subcategory.sort_order,
    'isActive', v_subcategory.is_active
  );
end;
$$;

create or replace function public.admin_reorder_community_categories(p_slugs text[])
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_count integer;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'communities.categories') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_slugs is null or cardinality(p_slugs) = 0 then
    raise exception using errcode = '22023', message = 'INVALID_CATEGORY';
  end if;

  select count(*) into v_count
  from public.community_categories c
  where c.slug = any(p_slugs);
  if v_count <> cardinality(p_slugs) then
    raise exception using errcode = 'P0002', message = 'CATEGORY_NOT_FOUND';
  end if;

  update public.community_categories c
  set sort_order = ordered.position * 10,
      updated_at = now()
  from (
    select value as slug, ordinality::integer as position
    from unnest(p_slugs) with ordinality as t(value, ordinality)
  ) ordered
  where c.slug = ordered.slug;

  perform public.write_audit_event(
    v_actor, 'COMMUNITY_CATEGORIES_REORDERED', 'COMMUNITY_CATEGORY', 'all',
    jsonb_build_object('slugs', p_slugs)
  );
end;
$$;

-- -------------------------------------------------------------- privileges

revoke all on function public.normalize_community_tag(text) from public, anon;
revoke all on function public.enforce_community_subcategory_category() from public, anon, authenticated;
revoke all on function public.enforce_community_category_change() from public, anon, authenticated;

revoke all on function public.create_community_categorized(text, text, text, text, text, text, public.community_visibility, public.community_join_policy, text, text, uuid[], uuid[], text[]) from public, anon;
revoke all on function public.update_community_taxonomy(uuid, text, uuid[], uuid[], text[]) from public, anon;
revoke all on function public.join_community(uuid) from public, anon;
revoke all on function public.invite_community_member(uuid, text) from public, anon;
revoke all on function public.accept_community_invitation(uuid) from public, anon;
revoke all on function public.decline_community_invitation(uuid) from public, anon;
revoke all on function public.list_community_invitations(uuid) from public, anon;
revoke all on function public.search_communities(text, text, uuid, text, text, text, uuid, text, text, text, text, boolean, integer, integer) from public, anon;
revoke all on function public.related_communities(uuid, integer) from public, anon;
revoke all on function public.recommended_communities(integer) from public, anon;
revoke all on function public.admin_community_taxonomy() from public, anon;
revoke all on function public.admin_save_community_category(text, text, text, text, integer, boolean, boolean) from public, anon;
revoke all on function public.admin_save_community_subcategory(uuid, text, text, text, text, integer, boolean, boolean) from public, anon;
revoke all on function public.admin_reorder_community_categories(text[]) from public, anon;

grant execute on function public.normalize_community_tag(text) to authenticated;
grant execute on function public.create_community_categorized(text, text, text, text, text, text, public.community_visibility, public.community_join_policy, text, text, uuid[], uuid[], text[]) to authenticated;
grant execute on function public.update_community_taxonomy(uuid, text, uuid[], uuid[], text[]) to authenticated;
grant execute on function public.join_community(uuid) to authenticated;
grant execute on function public.invite_community_member(uuid, text) to authenticated;
grant execute on function public.accept_community_invitation(uuid) to authenticated;
grant execute on function public.decline_community_invitation(uuid) to authenticated;
grant execute on function public.list_community_invitations(uuid) to authenticated;
grant execute on function public.search_communities(text, text, uuid, text, text, text, uuid, text, text, text, text, boolean, integer, integer) to authenticated;
grant execute on function public.related_communities(uuid, integer) to authenticated;
grant execute on function public.recommended_communities(integer) to authenticated;
grant execute on function public.admin_community_taxonomy() to authenticated;
grant execute on function public.admin_save_community_category(text, text, text, text, integer, boolean, boolean) to authenticated;
grant execute on function public.admin_save_community_subcategory(uuid, text, text, text, text, integer, boolean, boolean) to authenticated;
grant execute on function public.admin_reorder_community_categories(text[]) to authenticated;
