-- 0009: Community functions, counters and the membership state machine.
--
-- Why functions: creation and every membership change must be atomic and must
-- not trust the client. Each function reads auth.uid() itself, checks the
-- caller's real role, and writes in one transaction. The API calls these with
-- the user's own token, so the checks also hold when the REST API is bypassed.
--
-- Every function is SECURITY DEFINER with a fixed search_path. Execute is
-- granted to authenticated users only, except the helpers used in policies.

-- ------------------------------------------------------------ slug helper

create or replace function public.slugify(p_value text)
returns text
language sql
immutable
as $$
  select trim(both '-' from regexp_replace(lower(coalesce(p_value, '')), '[^a-z0-9]+', '-', 'g'));
$$;

-- ------------------------------------------------------- role helpers

-- The caller's approved role in a community, or null.
create or replace function public.community_role(p_community uuid)
returns public.membership_role
language sql
stable
security definer
set search_path = public
as $$
  select m.role
  from public.community_memberships m
  where m.community_id = p_community
    and m.user_id = auth.uid()
    and m.status = 'APPROVED'
  limit 1;
$$;

create or replace function public.is_community_member(p_community uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.community_memberships m
    where m.community_id = p_community
      and m.user_id = auth.uid()
      and m.status = 'APPROVED'
  );
$$;

create or replace function public.can_manage_community(p_community uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.community_role(p_community) in ('OWNER', 'ORGANISER'), false);
$$;

-- Storage policies receive the first folder of the object name, which is the
-- community id. The cast must never raise on a malformed path.
create or replace function public.can_manage_community_folder(p_folder text)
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
    else public.can_manage_community(p_folder::uuid)
  end;
$$;

create or replace function public.can_view_community_folder(p_folder text)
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
    else exists (
      select 1
      from public.communities c
      where c.id = p_folder::uuid
        and (c.visibility = 'PUBLIC' or public.is_community_member(c.id))
    )
  end;
$$;

-- ------------------------------------------------ member count maintenance

create or replace function public.refresh_community_member_count(p_community uuid)
returns void
language sql
security definer
set search_path = public
as $$
  -- updated_at is left alone: a new member is not an edit of the community.
  update public.communities c
     set member_count = (
           select count(*)
           from public.community_memberships m
           where m.community_id = c.id
             and m.status = 'APPROVED'
         )
   where c.id = p_community;
$$;

create or replace function public.sync_community_member_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_community_member_count(old.community_id);
    return old;
  end if;

  perform public.refresh_community_member_count(new.community_id);

  if tg_op = 'UPDATE' and new.community_id <> old.community_id then
    perform public.refresh_community_member_count(old.community_id);
  end if;

  return new;
end;
$$;

drop trigger if exists community_memberships_sync_count on public.community_memberships;
create trigger community_memberships_sync_count
  after insert or update or delete on public.community_memberships
  for each row
  execute function public.sync_community_member_count();

-- ------------------------------------------------------------ timestamps

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists community_memberships_touch_updated_at on public.community_memberships;
create trigger community_memberships_touch_updated_at
  before update on public.community_memberships
  for each row
  execute function public.touch_updated_at();

-- The communities table has no updated_at trigger on purpose: the
-- member_count update must not look like a community edit. The API sets
-- updated_at on a real update.

-- ------------------------------------------------------- create a community

-- Inserts the community and the first OWNER membership in one transaction.
-- A failure of either statement rolls the whole call back.
create or replace function public.create_community(
  p_name text,
  p_description text,
  p_country text,
  p_city text,
  p_category text,
  p_visibility public.community_visibility,
  p_join_policy public.community_join_policy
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
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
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
    name, slug, description, country, city, category, visibility, join_policy, created_by
  )
  values (
    btrim(p_name), v_slug, btrim(p_description), btrim(p_country), btrim(p_city),
    p_category, p_visibility, p_join_policy, v_uid
  )
  returning * into v_community;

  insert into public.community_memberships (
    community_id, user_id, role, status, approved_at, approved_by, joined_at
  )
  values (v_community.id, v_uid, 'OWNER', 'APPROVED', now(), v_uid, now());

  -- The membership trigger has updated member_count; read the fresh row.
  select * into v_community from public.communities c where c.id = v_community.id;
  return v_community;
end;
$$;

-- ------------------------------------------------------------ join a community

-- OPEN policy: an approved membership at once.
-- APPROVAL policy: a PENDING request, then a manager decides.
-- A PRIVATE community is not listed, but a direct link still needs the exact
-- policy above. A pending request never grants access to private content.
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

-- ---------------------------------------------------- review a join request

create or replace function public.review_membership(
  p_community uuid,
  p_membership uuid,
  p_decision public.membership_status
)
returns public.community_memberships
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_memberships;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  if p_decision not in ('APPROVED', 'REJECTED') then
    raise exception using errcode = '22023', message = 'INVALID_DECISION';
  end if;

  select * into v_row
  from public.community_memberships m
  where m.id = p_membership and m.community_id = p_community;

  if not found then
    raise exception using errcode = 'P0002', message = 'MEMBERSHIP_NOT_FOUND';
  end if;

  if not public.can_manage_community(p_community) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  -- Nobody reviews their own request. The service role is not exempt either.
  if v_row.user_id = v_uid then
    raise exception using errcode = 'P0001', message = 'CANNOT_REVIEW_OWN';
  end if;

  if v_row.status <> 'PENDING' then
    raise exception using errcode = 'P0001', message = 'ALREADY_REVIEWED';
  end if;

  update public.community_memberships m
     set status = p_decision,
         approved_at = case when p_decision = 'APPROVED' then now() end,
         approved_by = case when p_decision = 'APPROVED' then v_uid end,
         joined_at = case when p_decision = 'APPROVED' then now() end,
         updated_at = now()
   where m.id = p_membership
  returning * into v_row;

  return v_row;
end;
$$;

-- -------------------------------------------------------- change a role

-- Owner only. OWNER is not assignable here: use transfer_community_ownership.
create or replace function public.set_member_role(
  p_community uuid,
  p_membership uuid,
  p_role public.membership_role
)
returns public.community_memberships
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_memberships;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  if public.community_role(p_community) is distinct from 'OWNER' then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  if p_role = 'OWNER' then
    raise exception using errcode = 'P0001', message = 'USE_TRANSFER';
  end if;

  select * into v_row
  from public.community_memberships m
  where m.id = p_membership and m.community_id = p_community;

  if not found then
    raise exception using errcode = 'P0002', message = 'MEMBERSHIP_NOT_FOUND';
  end if;

  if v_row.status <> 'APPROVED' then
    raise exception using errcode = 'P0001', message = 'NOT_A_MEMBER';
  end if;

  if v_row.role = 'OWNER' then
    raise exception using errcode = 'P0001', message = 'CANNOT_CHANGE_OWNER';
  end if;

  if v_row.user_id = v_uid then
    raise exception using errcode = 'P0001', message = 'CANNOT_CHANGE_OWN_ROLE';
  end if;

  update public.community_memberships m
     set role = p_role, updated_at = now()
   where m.id = p_membership
  returning * into v_row;

  return v_row;
end;
$$;

-- ------------------------------------------------------- remove a member

create or replace function public.remove_community_member(
  p_community uuid,
  p_membership uuid
)
returns public.community_memberships
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor public.membership_role;
  v_row public.community_memberships;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  v_actor := public.community_role(p_community);
  if v_actor is null then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  select * into v_row
  from public.community_memberships m
  where m.id = p_membership and m.community_id = p_community;

  if not found then
    raise exception using errcode = 'P0002', message = 'MEMBERSHIP_NOT_FOUND';
  end if;

  if v_row.status <> 'APPROVED' then
    raise exception using errcode = 'P0001', message = 'NOT_A_MEMBER';
  end if;

  if v_row.role = 'OWNER' then
    raise exception using errcode = 'P0001', message = 'CANNOT_REMOVE_OWNER';
  end if;

  if v_row.user_id = v_uid then
    raise exception using errcode = 'P0001', message = 'USE_LEAVE';
  end if;

  -- An organiser may remove ordinary members only. The owner may remove
  -- organisers as well.
  if v_actor = 'ORGANISER' and v_row.role = 'ORGANISER' then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  update public.community_memberships m
     set status = 'REMOVED',
         role = 'MEMBER',
         joined_at = null,
         updated_at = now()
   where m.id = p_membership
  returning * into v_row;

  return v_row;
end;
$$;

-- ------------------------------------------------------- leave a community

create or replace function public.leave_community(p_community uuid)
returns public.community_memberships
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_memberships;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_row
  from public.community_memberships m
  where m.community_id = p_community and m.user_id = v_uid;

  if not found or v_row.status <> 'APPROVED' then
    raise exception using errcode = 'P0002', message = 'NOT_A_MEMBER';
  end if;

  -- The last owner cannot leave. Transfer ownership first.
  if v_row.role = 'OWNER' then
    raise exception using errcode = 'P0001', message = 'OWNER_MUST_TRANSFER';
  end if;

  update public.community_memberships m
     set status = 'LEFT',
         role = 'MEMBER',
         joined_at = null,
         updated_at = now()
   where m.id = v_row.id
  returning * into v_row;

  return v_row;
end;
$$;

-- ------------------------------------------------ cancel a pending request

create or replace function public.cancel_membership_request(p_community uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.community_memberships;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select * into v_row
  from public.community_memberships m
  where m.community_id = p_community and m.user_id = v_uid;

  if not found or v_row.status <> 'PENDING' then
    raise exception using errcode = 'P0002', message = 'NO_PENDING_REQUEST';
  end if;

  delete from public.community_memberships m where m.id = v_row.id;
end;
$$;

-- -------------------------------------------------- transfer ownership

create or replace function public.transfer_community_ownership(
  p_community uuid,
  p_new_owner uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.community_memberships;
  v_current public.community_memberships;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  if public.community_role(p_community) is distinct from 'OWNER' then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  if p_new_owner = v_uid then
    raise exception using errcode = 'P0001', message = 'ALREADY_OWNER';
  end if;

  select * into v_target
  from public.community_memberships m
  where m.community_id = p_community and m.user_id = p_new_owner and m.status = 'APPROVED';

  if not found then
    raise exception using errcode = 'P0001', message = 'NEW_OWNER_NOT_A_MEMBER';
  end if;

  select * into v_current
  from public.community_memberships m
  where m.community_id = p_community and m.user_id = v_uid;

  update public.community_memberships m
     set role = 'OWNER', updated_at = now()
   where m.id = v_target.id;

  -- The previous owner stays as an organiser, so the community is never left
  -- without a manager.
  update public.community_memberships m
     set role = 'ORGANISER', updated_at = now()
   where m.id = v_current.id;
end;
$$;

-- ------------------------------------------------------------- privileges

revoke all on function public.create_community(text, text, text, text, text, public.community_visibility, public.community_join_policy) from public, anon;
revoke all on function public.join_community(uuid) from public, anon;
revoke all on function public.review_membership(uuid, uuid, public.membership_status) from public, anon;
revoke all on function public.set_member_role(uuid, uuid, public.membership_role) from public, anon;
revoke all on function public.remove_community_member(uuid, uuid) from public, anon;
revoke all on function public.leave_community(uuid) from public, anon;
revoke all on function public.cancel_membership_request(uuid) from public, anon;
revoke all on function public.transfer_community_ownership(uuid, uuid) from public, anon;
revoke all on function public.refresh_community_member_count(uuid) from public, anon, authenticated;

grant execute on function public.create_community(text, text, text, text, text, public.community_visibility, public.community_join_policy) to authenticated;
grant execute on function public.join_community(uuid) to authenticated;
grant execute on function public.review_membership(uuid, uuid, public.membership_status) to authenticated;
grant execute on function public.set_member_role(uuid, uuid, public.membership_role) to authenticated;
grant execute on function public.remove_community_member(uuid, uuid) to authenticated;
grant execute on function public.leave_community(uuid) to authenticated;
grant execute on function public.cancel_membership_request(uuid) to authenticated;
grant execute on function public.transfer_community_ownership(uuid, uuid) to authenticated;

grant execute on function public.community_role(uuid) to authenticated;
grant execute on function public.is_community_member(uuid) to authenticated;
grant execute on function public.can_manage_community(uuid) to authenticated;
grant execute on function public.can_manage_community_folder(text) to authenticated;
grant execute on function public.can_view_community_folder(text) to authenticated;
