-- 0029: Read models for the administration overview and account restrictions.
--
-- Both functions are SECURITY DEFINER because the caller may not read
-- auth.users or other members' rows through the Data API. Each function checks
-- a database-resolved permission before it reads anything.

begin;

create or replace function public.role_management_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_active_restrictions bigint;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'users.view') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  select count(distinct ar.user_id)
    into v_active_restrictions
  from public.account_restrictions ar
  where ar.kind = 'ACCOUNT'
    and ar.revoked_at is null
    and (ar.expires_at is null or ar.expires_at > now());

  return jsonb_build_object(
    'users', jsonb_build_object(
      'total', (select count(*) from auth.users),
      'emailVerified', (select count(*) from auth.users where email_confirmed_at is not null),
      'emailUnverified', (select count(*) from auth.users where email_confirmed_at is null),
      'suspended', v_active_restrictions
    ),
    'roleCounts', coalesce((
      select jsonb_object_agg(counted.slug, counted.member_count)
      from (
        select r.slug, count(*) as member_count
        from public.user_roles ur
        join public.roles r on r.id = ur.role_id
        where ur.is_active
          and (ur.expires_at is null or ur.expires_at > now())
        group by r.slug
      ) counted
    ), '{}'::jsonb),
    'roles', jsonb_build_object(
      'total', (select count(*) from public.roles),
      'active', (select count(*) from public.roles where is_active),
      'custom', (select count(*) from public.roles where not is_system)
    ),
    'permissions', jsonb_build_object(
      'total', (select count(*) from public.permissions),
      'modules', (select count(distinct module) from public.permissions)
    ),
    'restrictions', jsonb_build_object(
      'active', (select count(*) from public.account_restrictions
        where revoked_at is null and (expires_at is null or expires_at > now())),
      'account', (select count(*) from public.account_restrictions
        where kind = 'ACCOUNT' and revoked_at is null and (expires_at is null or expires_at > now())),
      'messaging', (select count(*) from public.account_restrictions
        where kind = 'MESSAGING' and revoked_at is null and (expires_at is null or expires_at > now()))
    ),
    'recentAudit', case
      when public.rbac_has_permission(v_actor, 'audit.view') then coalesce((
        select jsonb_agg(recent.event)
        from (
          select jsonb_build_object(
            'id', a.id,
            'action', a.action,
            'actorId', a.actor_id,
            'targetType', a.target_type,
            'targetId', a.target_id,
            'createdAt', a.created_at
          ) as event
          from public.audit_events a
          order by a.created_at desc
          limit 5
        ) recent
      ), '[]'::jsonb)
      else '[]'::jsonb
    end
  );
end;
$$;

create or replace function public.role_management_active_restrictions()
returns table (
  restriction_id uuid,
  user_id uuid,
  email text,
  role_slug text,
  kind public.restriction_kind,
  reason text,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'users.suspend') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  return query
  select ar.id, ar.user_id, u.email::text, r.slug, ar.kind, ar.reason, ar.created_at, ar.expires_at
  from public.account_restrictions ar
  join auth.users u on u.id = ar.user_id
  left join public.user_roles ur on ur.user_id = ar.user_id
  left join public.roles r on r.id = ur.role_id
  where ar.revoked_at is null
    and (ar.expires_at is null or ar.expires_at > now())
  order by ar.created_at desc
  limit 200;
end;
$$;

revoke all on function public.role_management_overview() from public, anon;
revoke all on function public.role_management_active_restrictions() from public, anon;
grant execute on function public.role_management_overview() to authenticated;
grant execute on function public.role_management_active_restrictions() to authenticated;

commit;
