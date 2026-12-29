-- 0037: Complete user-management read models and account deactivation.
--
-- Adds:
--   * permission users.delete (Super Admin only by default; not granted to admin)
--   * role_management_list_users with verification filter, last login and
--     profile completion
--   * role_management_user_detail for the Manage member panel
--   * role_management_deactivate_user, a soft-delete workflow that keeps all
--     rows, revokes access through an ACCOUNT restriction, hides the profile
--     and writes an audit event.
--
-- Every function checks a database-resolved permission and takes the acting
-- user from auth.uid(). No client-supplied actor id is trusted.

begin;

insert into public.permissions (slug, display_name, description, module)
values (
  'users.delete',
  'Deactivate accounts',
  'Deactivate member accounts through the soft-delete workflow.',
  'users'
)
on conflict (slug) do update
set display_name = excluded.display_name,
    description = excluded.description,
    module = excluded.module;

-- ------------------------------------------------ directory with new columns

drop function if exists public.role_management_list_users(text, text, text, text, integer, integer);
drop function if exists public.role_management_list_users(text, text, text, text, text, integer, integer);

create function public.role_management_list_users(
  p_search text default null,
  p_role text default null,
  p_status text default null,
  p_verification text default null,
  p_sort text default 'newest',
  p_page integer default 1,
  p_limit integer default 20
)
returns table (
  user_id uuid,
  email text,
  registered_at timestamptz,
  email_verified boolean,
  full_name text,
  username text,
  country text,
  city text,
  bio text,
  occupation text,
  avatar_path text,
  role_slug text,
  role_name text,
  account_status text,
  total_count bigint,
  last_sign_in_at timestamptz,
  profile_completion integer,
  member_verified boolean
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_page integer := least(greatest(coalesce(p_page, 1), 1), 10000);
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
begin
  if v_user is null or not public.rbac_has_permission(v_user, 'users.view') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_status is not null and p_status not in ('ACTIVE', 'SUSPENDED') then
    raise exception using errcode = '22023', message = 'INVALID_STATUS';
  end if;
  if p_verification is not null and p_verification not in (
    'member_verified', 'member_unverified', 'email_verified', 'email_unverified'
  ) then
    raise exception using errcode = '22023', message = 'INVALID_VERIFICATION_FILTER';
  end if;
  if p_sort is null or p_sort not in ('newest', 'oldest', 'name_asc', 'name_desc') then
    raise exception using errcode = '22023', message = 'INVALID_SORT';
  end if;

  return query
  select
    u.id,
    u.email::text,
    u.created_at,
    (u.email_confirmed_at is not null),
    p.full_name,
    p.username,
    p.country_of_residence,
    p.city_of_residence,
    p.bio,
    p.occupation,
    p.avatar_path,
    r.slug,
    r.display_name,
    case when exists (
      select 1
      from public.account_restrictions ar
      where ar.user_id = u.id
        and ar.kind = 'ACCOUNT'
        and ar.revoked_at is null
        and (ar.expires_at is null or ar.expires_at > now())
    ) then 'SUSPENDED' else 'ACTIVE' end,
    count(*) over (),
    u.last_sign_in_at,
    least(100,
      (case when nullif(btrim(coalesce(p.full_name, '')), '') is not null then 20 else 0 end) +
      (case when nullif(btrim(coalesce(p.country_of_residence, '')), '') is not null then 15 else 0 end) +
      (case when nullif(btrim(coalesce(p.city_of_residence, '')), '') is not null then 15 else 0 end) +
      (case when nullif(btrim(coalesce(p.occupation, '')), '') is not null then 15 else 0 end) +
      (case when nullif(btrim(coalesce(p.bio, '')), '') is not null then 15 else 0 end) +
      (case when nullif(btrim(coalesce(p.avatar_path, '')), '') is not null then 10 else 0 end) +
      (case when exists (select 1 from public.user_interests ui where ui.user_id = u.id) then 10 else 0 end)
    ),
    coalesce(r.slug = 'verified_member', false)
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  left join public.user_roles ur on ur.user_id = u.id
  left join public.roles r on r.id = ur.role_id
  where (
    v_search is null
    or u.email ilike '%' || v_search || '%'
    or p.full_name ilike '%' || v_search || '%'
    or p.username ilike '%' || v_search || '%'
  )
  and (p_role is null or r.slug = p_role)
  and (
    p_status is null
    or p_status = case when exists (
      select 1
      from public.account_restrictions ar
      where ar.user_id = u.id
        and ar.kind = 'ACCOUNT'
        and ar.revoked_at is null
        and (ar.expires_at is null or ar.expires_at > now())
    ) then 'SUSPENDED' else 'ACTIVE' end
  )
  and (
    p_verification is null
    or (p_verification = 'member_verified' and r.slug = 'verified_member')
    or (p_verification = 'member_unverified' and coalesce(r.slug, '') <> 'verified_member')
    or (p_verification = 'email_verified' and u.email_confirmed_at is not null)
    or (p_verification = 'email_unverified' and u.email_confirmed_at is null)
  )
  order by
    case when p_sort = 'newest' then u.created_at end desc,
    case when p_sort = 'oldest' then u.created_at end asc,
    case when p_sort = 'name_asc' then lower(coalesce(p.full_name, u.email)) end asc,
    case when p_sort = 'name_desc' then lower(coalesce(p.full_name, u.email)) end desc,
    u.id
  limit v_limit
  offset (v_page - 1) * v_limit;
end;
$$;

revoke all on function public.role_management_list_users(text, text, text, text, text, integer, integer) from public, anon;
grant execute on function public.role_management_list_users(text, text, text, text, text, integer, integer) to authenticated;

-- ------------------------------------------------------------ user detail

create or replace function public.role_management_user_detail(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'users.view') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_user is null then
    raise exception using errcode = '22023', message = 'USER_NOT_FOUND';
  end if;

  select jsonb_build_object(
    'userId', u.id,
    'email', u.email::text,
    'registeredAt', u.created_at,
    'lastSignInAt', u.last_sign_in_at,
    'emailVerified', (u.email_confirmed_at is not null),
    'fullName', p.full_name,
    'username', p.username,
    'country', p.country_of_residence,
    'city', p.city_of_residence,
    'bio', p.bio,
    'occupation', p.occupation,
    'avatarPath', p.avatar_path,
    'roleSlug', r.slug,
    'roleName', r.display_name,
    'accountStatus', case when exists (
      select 1
      from public.account_restrictions ar
      where ar.user_id = u.id
        and ar.kind = 'ACCOUNT'
        and ar.revoked_at is null
        and (ar.expires_at is null or ar.expires_at > now())
    ) then 'SUSPENDED' else 'ACTIVE' end,
    'memberVerified', coalesce(r.slug = 'verified_member', false),
    'profileCompletion', least(100,
      (case when nullif(btrim(coalesce(p.full_name, '')), '') is not null then 20 else 0 end) +
      (case when nullif(btrim(coalesce(p.country_of_residence, '')), '') is not null then 15 else 0 end) +
      (case when nullif(btrim(coalesce(p.city_of_residence, '')), '') is not null then 15 else 0 end) +
      (case when nullif(btrim(coalesce(p.occupation, '')), '') is not null then 15 else 0 end) +
      (case when nullif(btrim(coalesce(p.bio, '')), '') is not null then 15 else 0 end) +
      (case when nullif(btrim(coalesce(p.avatar_path, '')), '') is not null then 10 else 0 end) +
      (case when exists (select 1 from public.user_interests ui where ui.user_id = u.id) then 10 else 0 end)
    ),
    'interests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'name', i.name,
        'category', i.category,
        'isCustom', i.is_custom
      ) order by i.sort_order, i.name)
      from public.user_interests ui
      join public.interests i on i.id = ui.interest_id
      where ui.user_id = u.id
    ), '[]'::jsonb),
    'activeRestriction', (
      select jsonb_build_object(
        'reason', ar.reason,
        'createdAt', ar.created_at,
        'expiresAt', ar.expires_at
      )
      from public.account_restrictions ar
      where ar.user_id = u.id
        and ar.kind = 'ACCOUNT'
        and ar.revoked_at is null
        and (ar.expires_at is null or ar.expires_at > now())
      order by ar.created_at desc
      limit 1
    )
  )
  into v_result
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  left join public.user_roles ur on ur.user_id = u.id
  left join public.roles r on r.id = ur.role_id
  where u.id = p_user;

  if v_result is null then
    raise exception using errcode = 'P0002', message = 'USER_NOT_FOUND';
  end if;

  return v_result;
end;
$$;

revoke all on function public.role_management_user_detail(uuid) from public, anon;
grant execute on function public.role_management_user_detail(uuid) to authenticated;

-- ---------------------------------------------------- account deactivation

create or replace function public.role_management_deactivate_user(
  p_user uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_target_role text;
  v_restriction_id uuid;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'users.delete') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_user is null or p_user = v_actor then
    raise exception using errcode = '42501', message = 'CANNOT_DEACTIVATE_SELF';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then
    raise exception using errcode = '22023', message = 'INVALID_REASON';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception using errcode = 'P0002', message = 'USER_NOT_FOUND';
  end if;

  select r.slug into v_target_role
  from public.user_roles ur
  join public.roles r on r.id = ur.role_id
  where ur.user_id = p_user
  for update of ur;
  if v_target_role = 'super_admin' then
    raise exception using errcode = '42501', message = 'PROTECTED_ACCOUNT';
  end if;

  -- Soft delete only: revoke active account restrictions and add a permanent
  -- one. Rows, history and audit records are kept.
  update public.account_restrictions
  set revoked_at = now(), revoked_by = v_actor
  where user_id = p_user
    and kind = 'ACCOUNT'
    and revoked_at is null
    and (expires_at is null or expires_at > now());

  insert into public.account_restrictions (user_id, kind, reason, created_by, expires_at)
  values (p_user, 'ACCOUNT', btrim(p_reason), v_actor, null)
  returning id into v_restriction_id;

  -- Hide the profile from discovery and other members while deactivated.
  update public.profiles
  set profile_visibility = 'PRIVATE',
      discoverable = false
  where user_id = p_user;

  perform public.write_audit_event(
    v_actor,
    'USER_DEACTIVATED',
    'USER',
    p_user::text,
    jsonb_build_object('reason', btrim(p_reason), 'restriction_id', v_restriction_id)
  );

  return jsonb_build_object('userId', p_user, 'status', 'DEACTIVATED');
end;
$$;

revoke all on function public.role_management_deactivate_user(uuid, text) from public, anon;
grant execute on function public.role_management_deactivate_user(uuid, text) to authenticated;

commit;
