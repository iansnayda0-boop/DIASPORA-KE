-- 0028: Extensible, permission-based authorization.
--
-- user_roles remains the single assignment row per Auth user. role_id is the
-- canonical assignment; role is retained as a compatibility projection for
-- older application functions while they are migrated.

begin;

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  display_name text not null,
  description text not null default '',
  is_system boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint roles_slug_format check (slug ~ '^[a-z][a-z0-9_]{1,39}$'),
  constraint roles_name_length check (char_length(btrim(display_name)) between 2 and 80),
  constraint roles_description_length check (char_length(description) <= 500)
);

create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  display_name text not null,
  description text not null default '',
  module text not null,
  created_at timestamptz not null default now(),
  constraint permissions_slug_format check (slug ~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$'),
  constraint permissions_name_length check (char_length(btrim(display_name)) between 2 and 80),
  constraint permissions_module_format check (module ~ '^[a-z][a-z0-9_]*$'),
  constraint permissions_description_length check (char_length(description) <= 500)
);

create table if not exists public.role_permissions (
  role_id uuid not null references public.roles (id) on delete restrict,
  permission_id uuid not null references public.permissions (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (role_id, permission_id)
);

insert into public.roles (slug, display_name, description, is_system)
values
  ('super_admin', 'Super Admin', 'Full platform administration.', true),
  ('admin', 'Admin', 'General platform administration.', true),
  ('moderator', 'Moderator', 'Community safety and moderation.', true),
  ('community_organiser', 'Community Organiser', 'Community management capabilities.', true),
  ('verified_member', 'Verified Member', 'A member verified by the Diaspora KE team.', true),
  ('member', 'Member', 'Standard registered member.', true),
  ('restricted', 'Restricted', 'No member capabilities while an account is restricted.', true)
on conflict (slug) do update
set display_name = excluded.display_name,
    is_system = true,
    updated_at = now();

insert into public.permissions (slug, display_name, description, module)
values
  ('users.view', 'View users', 'View the authorized user directory.', 'users'),
  ('users.edit', 'Manage profiles', 'Edit allowed profile details for members.', 'users'),
  ('users.verify', 'Verify members', 'Grant or revoke verified-member status.', 'users'),
  ('users.suspend', 'Suspend accounts', 'Suspend or reactivate ordinary accounts.', 'users'),
  ('roles.view', 'View roles', 'View role definitions and assignment history.', 'roles'),
  ('roles.assign', 'Assign member roles', 'Assign member-level roles.', 'roles'),
  ('roles.assign_moderator', 'Assign moderators', 'Assign or remove moderator roles.', 'roles'),
  ('roles.assign_admin', 'Assign administrators', 'Assign or remove administrator roles.', 'roles'),
  ('roles.assign_super_admin', 'Assign super administrators', 'Assign or remove super-admin roles.', 'roles'),
  ('roles.assign_custom', 'Assign custom roles', 'Assign custom roles.', 'roles'),
  ('roles.create', 'Create roles', 'Create custom roles.', 'roles'),
  ('roles.edit', 'Edit roles', 'Edit or deactivate custom roles.', 'roles'),
  ('roles.delete', 'Delete roles', 'Delete eligible custom roles.', 'roles'),
  ('permissions.manage', 'Manage permissions', 'Create permissions and configure role grants.', 'permissions'),
  ('profiles.manage', 'Manage profiles', 'Review and manage profile information.', 'profiles'),
  ('communities.manage', 'Manage communities', 'Manage community-wide administration.', 'communities'),
  ('reports.view', 'View reports', 'Read content and user reports.', 'reports'),
  ('reports.manage', 'Manage reports', 'Review and resolve content and user reports.', 'reports'),
  ('analytics.view', 'View analytics', 'View platform analytics and reports.', 'analytics'),
  ('settings.manage', 'Manage settings', 'Manage platform-wide settings.', 'settings'),
  ('audit.view', 'View audit logs', 'Review security-sensitive activity logs.', 'audit'),
  ('member.profile', 'Manage own profile', 'Create and manage the member''s own profile.', 'member'),
  ('member.report', 'Submit reports', 'Report users or content to the moderation team.', 'member'),
  ('member.discover', 'Discover members', 'Use member discovery features.', 'member'),
  ('member.communities', 'Participate in communities', 'Participate in permitted communities.', 'member'),
  ('member.connections', 'Connect with members', 'Manage member connections.', 'member'),
  ('member.messaging', 'Use messaging', 'Send messages when messaging is enabled.', 'member'),
  ('member.events', 'Use events', 'Participate in permitted events.', 'member'),
  ('account.status', 'View account status', 'Read the member''s own account status.', 'account'),
  ('support.contact', 'Contact support', 'Access account support features.', 'support')
on conflict (slug) do update
set display_name = excluded.display_name,
    description = excluded.description,
    module = excluded.module;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on
  (r.slug = 'member' and p.slug in (
    'member.profile', 'member.report', 'member.discover', 'member.communities', 'member.connections',
    'member.events', 'account.status', 'support.contact'
  ))
  or (r.slug = 'verified_member' and p.slug in (
    'member.profile', 'member.report', 'member.discover', 'member.communities', 'member.connections',
    'member.messaging', 'member.events', 'account.status', 'support.contact'
  ))
  or (r.slug = 'moderator' and p.slug in (
    'member.profile', 'member.report', 'member.discover', 'member.communities', 'member.connections',
    'member.events', 'reports.view', 'reports.manage', 'audit.view', 'account.status', 'support.contact'
  ))
  or (r.slug = 'community_organiser' and p.slug in (
    'member.profile', 'member.report', 'member.discover', 'member.communities', 'member.connections',
    'member.events', 'communities.manage', 'account.status', 'support.contact'
  ))
  or (r.slug = 'admin' and p.slug in (
    'member.profile', 'member.report', 'member.discover', 'member.communities', 'member.connections',
    'member.events', 'users.view', 'users.edit', 'users.verify', 'users.suspend',
    'roles.view', 'roles.assign', 'roles.assign_moderator', 'reports.view',
    'reports.manage', 'profiles.manage', 'communities.manage', 'analytics.view', 'audit.view',
    'account.status', 'support.contact'
  ))
on conflict do nothing;

alter table public.user_roles
  add column if not exists role_id uuid references public.roles (id) on delete restrict,
  add column if not exists is_active boolean not null default true,
  add column if not exists expires_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

update public.user_roles ur
set role_id = r.id
from public.roles r
where ur.role_id is null
  and r.slug = case ur.role
    when 'MODERATOR' then 'moderator'
    when 'ADMINISTRATOR' then 'admin'
    when 'COMMUNITY_ORGANISER' then 'community_organiser'
    else 'member'
  end;

insert into public.user_roles (user_id, role, role_id)
select u.id, 'DIASPORA_MEMBER', r.id
from auth.users u
cross join public.roles r
where r.slug = 'member'
  and not exists (
    select 1 from public.user_roles existing where existing.user_id = u.id
  );

alter table public.user_roles
  alter column role_id set not null;

create index if not exists user_roles_role_id_idx on public.user_roles (role_id);
create index if not exists user_roles_active_expiry_idx
  on public.user_roles (user_id, expires_at)
  where is_active;

create table if not exists public.role_assignment_logs (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid references auth.users (id) on delete set null,
  target_user_id_snapshot uuid not null,
  previous_role text,
  new_role text not null,
  expires_at timestamptz,
  action text not null,
  performed_by uuid references auth.users (id) on delete set null,
  reason text not null,
  created_at timestamptz not null default now(),
  constraint role_assignment_logs_action check (action in (
    'INITIAL_ASSIGNMENT', 'ASSIGNED', 'MODIFIED', 'REVOKED', 'BOOTSTRAPPED'
  )),
  constraint role_assignment_logs_reason_length
    check (char_length(btrim(reason)) between 3 and 500)
);

create index if not exists role_assignment_logs_target_idx
  on public.role_assignment_logs (target_user_id_snapshot, created_at desc);
create index if not exists role_assignment_logs_actor_idx
  on public.role_assignment_logs (performed_by, created_at desc);

insert into public.role_assignment_logs (
  target_user_id, target_user_id_snapshot, previous_role, new_role, action, reason
)
select ur.user_id, ur.user_id, null, r.slug, 'INITIAL_ASSIGNMENT',
       'Existing assignment recorded during RBAC migration'
from public.user_roles ur
join public.roles r on r.id = ur.role_id
where not exists (
  select 1
  from public.role_assignment_logs l
  where l.target_user_id_snapshot = ur.user_id
    and l.action = 'INITIAL_ASSIGNMENT'
);

alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles enable row level security;
alter table public.role_assignment_logs enable row level security;

revoke all on public.roles, public.permissions, public.role_permissions,
  public.user_roles, public.role_assignment_logs from anon, authenticated;
grant select on public.roles, public.permissions, public.role_permissions,
  public.user_roles, public.role_assignment_logs to authenticated;

create or replace function public.rbac_has_permission(p_user uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce(
    not public.is_account_suspended(p_user)
    and exists (
      select 1
      from public.user_roles ur
      join public.roles r on r.id = ur.role_id
      where ur.user_id = p_user
        and ur.is_active
        and (ur.expires_at is null or ur.expires_at > now())
        and r.is_active
        and (
          r.slug = 'super_admin'
          or exists (
            select 1
            from public.role_permissions rp
            join public.permissions p on p.id = rp.permission_id
            where rp.role_id = r.id
              and p.slug = p_permission
          )
        )
    ),
    false
  );
$$;

create or replace function public.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null
     and public.rbac_has_permission(auth.uid(), p_permission);
$$;

create or replace function public.is_my_account_suspended()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select auth.uid() is null or public.is_account_suspended(auth.uid());
$$;

create or replace function public.is_my_messaging_restricted()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select auth.uid() is null or public.is_messaging_restricted(auth.uid());
$$;

drop policy if exists "roles: administrators can read" on public.roles;
create policy "roles: administrators can read"
  on public.roles for select to authenticated
  using (public.has_permission('roles.view'));

drop policy if exists "permissions: administrators can read" on public.permissions;
create policy "permissions: administrators can read"
  on public.permissions for select to authenticated
  using (public.has_permission('roles.view'));

drop policy if exists "role permissions: administrators can read" on public.role_permissions;
create policy "role permissions: administrators can read"
  on public.role_permissions for select to authenticated
  using (public.has_permission('roles.view'));

drop policy if exists "user roles: read own" on public.user_roles;
create policy "user roles: read own"
  on public.user_roles for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "role assignment logs: authorized read" on public.role_assignment_logs;
create policy "role assignment logs: authorized read"
  on public.role_assignment_logs for select to authenticated
  using (
    public.has_permission('audit.view')
    or public.has_permission('roles.view')
    or auth.uid() = target_user_id_snapshot
  );

drop policy if exists "reports: read own or moderate" on public.reports;
create policy "reports: read own or moderate"
  on public.reports for select to authenticated
  using (
    reporter_id = auth.uid()
    or public.has_permission('reports.view')
    or public.has_permission('reports.manage')
  );

drop policy if exists "report evidence: moderators only" on public.report_evidence;
create policy "report evidence: moderators only"
  on public.report_evidence for select to authenticated
  using (public.has_permission('reports.manage'));

drop policy if exists "report status events: moderators only" on public.report_status_events;
create policy "report status events: moderators only"
  on public.report_status_events for select to authenticated
  using (public.has_permission('reports.manage'));

drop policy if exists "moderation actions: moderator or target" on public.moderation_actions;
create policy "moderation actions: moderator or target"
  on public.moderation_actions for select to authenticated
  using (public.has_permission('reports.manage') or target_user_id = auth.uid());

drop policy if exists "moderation notes: moderators only" on public.moderation_notes;
create policy "moderation notes: moderators only"
  on public.moderation_notes for select to authenticated
  using (public.has_permission('reports.manage'));

drop policy if exists "profiles: suspended read restriction" on public.profiles;
create policy "profiles: suspended read restriction"
  on public.profiles as restrictive for select to authenticated
  using (not public.is_my_account_suspended() or user_id = auth.uid());

drop policy if exists "user interests: suspended read restriction" on public.user_interests;
create policy "user interests: suspended read restriction"
  on public.user_interests as restrictive for select to authenticated
  using (not public.is_my_account_suspended() or user_id = auth.uid());

drop policy if exists "communities: suspended read restriction" on public.communities;
create policy "communities: suspended read restriction"
  on public.communities as restrictive for select to authenticated
  using (not public.is_my_account_suspended());

drop policy if exists "community memberships: suspended read restriction" on public.community_memberships;
create policy "community memberships: suspended read restriction"
  on public.community_memberships as restrictive for select to authenticated
  using (not public.is_my_account_suspended() or user_id = auth.uid());

drop policy if exists "events: suspended read restriction" on public.events;
create policy "events: suspended read restriction"
  on public.events as restrictive for select to authenticated
  using (not public.is_my_account_suspended() or organizer_id = auth.uid());

drop policy if exists "event attendees: suspended read restriction" on public.event_attendees;
create policy "event attendees: suspended read restriction"
  on public.event_attendees as restrictive for select to authenticated
  using (not public.is_my_account_suspended() or user_id = auth.uid());

drop policy if exists "connection requests: suspended read restriction" on public.connection_requests;
create policy "connection requests: suspended read restriction"
  on public.connection_requests as restrictive for select to authenticated
  using (
    not public.is_my_account_suspended()
    or sender_id = auth.uid()
    or recipient_id = auth.uid()
  );

drop policy if exists "blocks: suspended read restriction" on public.blocks;
create policy "blocks: suspended read restriction"
  on public.blocks as restrictive for select to authenticated
  using (not public.is_my_account_suspended() or blocker_id = auth.uid());

drop policy if exists "conversations: suspended read restriction" on public.conversations;
create policy "conversations: suspended read restriction"
  on public.conversations as restrictive for select to authenticated
  using (
    not public.is_my_account_suspended()
    or exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = conversations.id and cm.user_id = auth.uid()
    )
  );

drop policy if exists "messages: suspended read restriction" on public.messages;
create policy "messages: suspended read restriction"
  on public.messages as restrictive for select to authenticated
  using (
    not public.is_my_account_suspended()
    or exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid()
    )
  );

drop policy if exists "reports: suspended read restriction" on public.reports;
create policy "reports: suspended read restriction"
  on public.reports as restrictive for select to authenticated
  using (not public.is_my_account_suspended() or reporter_id = auth.uid());

create or replace function public.get_my_rbac_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_role_slug text;
  v_role_name text;
  v_permissions text[];
  v_suspension jsonb;
begin
  if v_user is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;

  select r.slug, r.display_name
    into v_role_slug, v_role_name
  from public.user_roles ur
  join public.roles r on r.id = ur.role_id
  where ur.user_id = v_user
    and ur.is_active
    and (ur.expires_at is null or ur.expires_at > now())
    and r.is_active;

  if v_role_slug = 'super_admin' and not public.is_account_suspended(v_user) then
    select coalesce(array_agg(p.slug order by p.slug), '{}'::text[])
      into v_permissions
    from public.permissions p;
  elsif v_role_slug is not null and not public.is_account_suspended(v_user) then
    select coalesce(array_agg(p.slug order by p.slug), '{}'::text[])
      into v_permissions
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    where ur.user_id = v_user
      and ur.is_active
      and (ur.expires_at is null or ur.expires_at > now());
  else
    v_permissions := '{}'::text[];
  end if;

  select jsonb_build_object(
    'reason', ar.reason,
    'expiresAt', ar.expires_at
  )
  into v_suspension
  from public.account_restrictions ar
  where ar.user_id = v_user
    and ar.kind = 'ACCOUNT'
    and ar.revoked_at is null
    and (ar.expires_at is null or ar.expires_at > now())
  order by ar.created_at desc
  limit 1;

  return jsonb_build_object(
    'role', v_role_slug,
    'roleName', v_role_name,
    'permissions', coalesce(v_permissions, '{}'::text[]),
    'accountStatus', case when v_suspension is null then 'ACTIVE' else 'SUSPENDED' end,
    'restriction', v_suspension
  );
end;
$$;

drop function if exists public.role_management_list_users(text, text, text, text, integer, integer);
create or replace function public.role_management_list_users(
  p_search text default null,
  p_role text default null,
  p_status text default null,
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
  total_count bigint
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
    count(*) over ()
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

create or replace function public.role_management_assign_role(
  p_user uuid,
  p_role_slug text,
  p_reason text,
  p_expires_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor uuid := auth.uid();
  v_old_slug text;
  v_role public.roles;
  v_legacy_role public.app_role;
  v_action text;
  v_super_admin_count bigint;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'roles.assign') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_user is null or p_user = v_actor then
    raise exception using errcode = '42501', message = 'CANNOT_ASSIGN_SELF';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then
    raise exception using errcode = '22023', message = 'INVALID_REASON';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception using errcode = '22023', message = 'INVALID_EXPIRY';
  end if;

  select * into v_role
  from public.roles
  where slug = p_role_slug and is_active;
  if not found then
    raise exception using errcode = 'P0002', message = 'ROLE_NOT_FOUND';
  end if;
  if v_role.slug = 'super_admin' and p_expires_at is not null then
    raise exception using errcode = '22023', message = 'SUPER_ADMIN_CANNOT_EXPIRE';
  end if;
  if v_role.slug = 'restricted' then
    raise exception using errcode = '22023', message = 'USE_ACCOUNT_SUSPENSION';
  end if;

  if v_role.slug = 'verified_member' and not public.rbac_has_permission(v_actor, 'users.verify') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  elsif v_role.slug = 'moderator' and not public.rbac_has_permission(v_actor, 'roles.assign_moderator') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  elsif v_role.slug = 'admin' and not public.rbac_has_permission(v_actor, 'roles.assign_admin') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  elsif v_role.slug = 'super_admin' and not public.rbac_has_permission(v_actor, 'roles.assign_super_admin') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  elsif v_role.is_system = false and not public.rbac_has_permission(v_actor, 'roles.assign_custom') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;

  if not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception using errcode = 'P0002', message = 'USER_NOT_FOUND';
  end if;

  select r.slug into v_old_slug
  from public.user_roles ur
  join public.roles r on r.id = ur.role_id
  where ur.user_id = p_user
  for update of ur;
  if not found then
    raise exception using errcode = 'P0002', message = 'USER_ROLE_NOT_FOUND';
  end if;

  if v_old_slug = 'super_admin' or v_role.slug = 'super_admin' then
    perform pg_advisory_xact_lock(82021, 28001);
  end if;

  if v_old_slug = 'super_admin' and v_role.slug <> 'super_admin' then
    select count(*) into v_super_admin_count
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where r.slug = 'super_admin'
      and ur.is_active
      and (ur.expires_at is null or ur.expires_at > now());
    if v_super_admin_count <= 1 then
      raise exception using errcode = 'P0001', message = 'LAST_SUPER_ADMIN';
    end if;
  end if;

  v_legacy_role := case v_role.slug
    when 'super_admin' then 'ADMINISTRATOR'::public.app_role
    when 'admin' then 'ADMINISTRATOR'::public.app_role
    when 'moderator' then 'MODERATOR'::public.app_role
    when 'community_organiser' then 'COMMUNITY_ORGANISER'::public.app_role
    else 'DIASPORA_MEMBER'::public.app_role
  end;
  v_action := case
    when v_old_slug = v_role.slug then 'MODIFIED'
    when v_role.slug = 'member' and v_old_slug <> 'member' then 'REVOKED'
    when v_old_slug = 'member' then 'ASSIGNED'
    else 'MODIFIED'
  end;

  update public.user_roles
  set role_id = v_role.id,
      role = v_legacy_role,
      is_active = true,
  expires_at = p_expires_at,
      granted_at = now(),
      granted_by = v_actor,
      updated_at = now()
  where user_id = p_user;

  insert into public.role_assignment_logs (
    target_user_id, target_user_id_snapshot, previous_role, new_role,
    expires_at, action, performed_by, reason
  )
  values (
    p_user, p_user, v_old_slug, v_role.slug, p_expires_at, v_action, v_actor, btrim(p_reason)
  );

  perform public.write_audit_event(
    v_actor, 'ROLE_' || v_action, 'USER', p_user::text,
    jsonb_build_object(
      'previous_role', v_old_slug, 'new_role', v_role.slug,
      'expires_at', p_expires_at, 'reason', btrim(p_reason)
    )
  );

  return jsonb_build_object('userId', p_user, 'role', v_role.slug, 'action', v_action);
end;
$$;

create or replace function public.role_management_set_account_status(
  p_user uuid,
  p_status text,
  p_reason text default null,
  p_expires_at timestamptz default null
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
  v_super_admin_count bigint;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'users.suspend') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_user is null or p_user = v_actor then
    raise exception using errcode = '42501', message = 'CANNOT_CHANGE_SELF_STATUS';
  end if;
  if p_status is null or p_status not in ('ACTIVE', 'SUSPENDED') then
    raise exception using errcode = '22023', message = 'INVALID_STATUS';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception using errcode = 'P0002', message = 'USER_NOT_FOUND';
  end if;

  select r.slug into v_target_role
  from public.user_roles ur
  join public.roles r on r.id = ur.role_id
  where ur.user_id = p_user;
  if v_target_role = 'super_admin'
     and not public.rbac_has_permission(v_actor, 'roles.assign_super_admin') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if v_target_role in ('admin', 'moderator')
     and not public.rbac_has_permission(v_actor, 'roles.assign_super_admin') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if v_target_role = 'super_admin' and p_status = 'SUSPENDED' then
    perform pg_advisory_xact_lock(82021, 28001);
    select count(*) into v_super_admin_count
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where r.slug = 'super_admin'
      and ur.is_active
      and (ur.expires_at is null or ur.expires_at > now())
      and not public.is_account_suspended(ur.user_id);
    if v_super_admin_count <= 1 then
      raise exception using errcode = 'P0001', message = 'LAST_SUPER_ADMIN';
    end if;
  end if;

  if p_status = 'SUSPENDED' then
    if p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then
      raise exception using errcode = '22023', message = 'INVALID_REASON';
    end if;
    if p_expires_at is not null and p_expires_at <= now() then
      raise exception using errcode = '22023', message = 'INVALID_EXPIRY';
    end if;

    update public.account_restrictions
    set revoked_at = now(), revoked_by = v_actor
    where user_id = p_user
      and kind = 'ACCOUNT'
      and revoked_at is null
      and (expires_at is null or expires_at > now());

    insert into public.account_restrictions (
      user_id, kind, reason, created_by, expires_at
    )
    values (p_user, 'ACCOUNT', btrim(p_reason), v_actor, p_expires_at)
    returning id into v_restriction_id;
  else
    update public.account_restrictions
    set revoked_at = now(), revoked_by = v_actor
    where user_id = p_user
      and kind = 'ACCOUNT'
      and revoked_at is null
      and (expires_at is null or expires_at > now());
  end if;

  perform public.write_audit_event(
    v_actor, 'ACCOUNT_' || p_status, 'USER', p_user::text,
    jsonb_build_object('reason', nullif(btrim(coalesce(p_reason, '')), ''),
      'expires_at', p_expires_at, 'restriction_id', v_restriction_id)
  );

  return jsonb_build_object('userId', p_user, 'status', p_status);
end;
$$;

create or replace function public.role_management_update_profile(
  p_user uuid,
  p_full_name text,
  p_username text,
  p_country text,
  p_city text,
  p_bio text,
  p_occupation text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_profile public.profiles;
  v_fields text[];
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'users.edit') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_user is null then
    raise exception using errcode = '22023', message = 'INVALID_PROFILE';
  end if;
  if p_full_name is not null and char_length(btrim(p_full_name)) not between 2 and 100 then
    raise exception using errcode = '22023', message = 'INVALID_PROFILE';
  end if;
  if p_username is not null and p_username !~ '^[a-z0-9_]{3,30}$' then
    raise exception using errcode = '22023', message = 'INVALID_PROFILE';
  end if;
  if p_country is not null and char_length(btrim(p_country)) not between 2 and 60 then
    raise exception using errcode = '22023', message = 'INVALID_PROFILE';
  end if;
  if p_city is not null and char_length(btrim(p_city)) not between 2 and 80 then
    raise exception using errcode = '22023', message = 'INVALID_PROFILE';
  end if;
  if p_bio is not null and char_length(p_bio) > 500 then
    raise exception using errcode = '22023', message = 'INVALID_PROFILE';
  end if;
  if p_occupation is not null and char_length(p_occupation) > 100 then
    raise exception using errcode = '22023', message = 'INVALID_PROFILE';
  end if;

  select * into v_profile
  from public.profiles
  where user_id = p_user
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'USER_NOT_FOUND';
  end if;

  v_fields := array_remove(array[
    case when v_profile.full_name is distinct from p_full_name then 'full_name' end,
    case when v_profile.username is distinct from p_username then 'username' end,
    case when v_profile.country_of_residence is distinct from p_country then 'country' end,
    case when v_profile.city_of_residence is distinct from p_city then 'city' end,
    case when v_profile.bio is distinct from p_bio then 'bio' end,
    case when v_profile.occupation is distinct from p_occupation then 'occupation' end
  ], null);
  if cardinality(v_fields) = 0 then
    raise exception using errcode = 'P0001', message = 'NO_PROFILE_CHANGES';
  end if;

  update public.profiles
  set full_name = nullif(btrim(coalesce(p_full_name, '')), ''),
      username = p_username,
      country_of_residence = nullif(btrim(coalesce(p_country, '')), ''),
      city_of_residence = nullif(btrim(coalesce(p_city, '')), ''),
      bio = nullif(btrim(coalesce(p_bio, '')), ''),
      occupation = nullif(btrim(coalesce(p_occupation, '')), '')
  where user_id = p_user;

  perform public.write_audit_event(
    v_actor, 'USER_PROFILE_UPDATED', 'USER', p_user::text,
    jsonb_build_object('fields', v_fields)
  );
end;
$$;

create or replace function public.role_management_save_role(
  p_slug text,
  p_display_name text,
  p_description text,
  p_active boolean,
  p_create boolean
)
returns public.roles
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_role public.roles;
begin
  if v_actor is null
     or not public.rbac_has_permission(
       v_actor,
       case when p_create then 'roles.create' else 'roles.edit' end
     ) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_slug is null
     or p_display_name is null
     or p_slug !~ '^[a-z][a-z0-9_]{1,39}$'
     or char_length(btrim(p_display_name)) not between 2 and 80
     or char_length(coalesce(p_description, '')) > 500 then
    raise exception using errcode = '22023', message = 'INVALID_ROLE';
  end if;

  if p_create then
    insert into public.roles (slug, display_name, description, is_active)
    values (p_slug, btrim(p_display_name), coalesce(p_description, ''), coalesce(p_active, true))
    returning * into v_role;
    perform public.write_audit_event(
      v_actor, 'ROLE_CREATED', 'ROLE', v_role.slug,
      jsonb_build_object('display_name', v_role.display_name)
    );
  else
    update public.roles
    set display_name = btrim(p_display_name),
        description = coalesce(p_description, ''),
        is_active = case when is_system then true else coalesce(p_active, is_active) end,
        updated_at = now()
    where slug = p_slug
    returning * into v_role;
    if not found then
      raise exception using errcode = 'P0002', message = 'ROLE_NOT_FOUND';
    end if;
    perform public.write_audit_event(
      v_actor, 'ROLE_UPDATED', 'ROLE', v_role.slug,
      jsonb_build_object('display_name', v_role.display_name, 'is_active', v_role.is_active)
    );
  end if;
  return v_role;
end;
$$;

create or replace function public.role_management_save_permission(
  p_slug text,
  p_display_name text,
  p_description text,
  p_module text
)
returns public.permissions
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_permission public.permissions;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'permissions.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  if p_slug is null
     or p_display_name is null
     or p_module is null
     or p_slug !~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$'
     or p_module !~ '^[a-z][a-z0-9_]*$'
     or char_length(btrim(p_display_name)) not between 2 and 80
     or char_length(coalesce(p_description, '')) > 500 then
    raise exception using errcode = '22023', message = 'INVALID_PERMISSION';
  end if;

  insert into public.permissions (slug, display_name, description, module)
  values (p_slug, btrim(p_display_name), coalesce(p_description, ''), p_module)
  on conflict (slug) do update
    set display_name = excluded.display_name,
        description = excluded.description,
        module = excluded.module
  returning * into v_permission;

  perform public.write_audit_event(
    v_actor, 'PERMISSION_SAVED', 'PERMISSION', v_permission.slug,
    jsonb_build_object('module', v_permission.module)
  );
  return v_permission;
end;
$$;

create or replace function public.role_management_delete_role(p_slug text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_role public.roles;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'roles.delete') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  select * into v_role from public.roles where slug = p_slug;
  if not found then
    raise exception using errcode = 'P0002', message = 'ROLE_NOT_FOUND';
  end if;
  if v_role.is_system then
    raise exception using errcode = '42501', message = 'SYSTEM_ROLE_PROTECTED';
  end if;
  if exists (select 1 from public.user_roles ur where ur.role_id = v_role.id) then
    raise exception using errcode = 'P0001', message = 'ROLE_IN_USE';
  end if;

  delete from public.role_permissions rp where rp.role_id = v_role.id;
  delete from public.roles r where r.id = v_role.id;
  perform public.write_audit_event(
    v_actor, 'ROLE_DELETED', 'ROLE', v_role.slug,
    jsonb_build_object('display_name', v_role.display_name)
  );
end;
$$;

create or replace function public.role_management_set_permissions(
  p_role_slug text,
  p_permission_slugs text[]
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid := auth.uid();
  v_role public.roles;
  v_blocked_permission boolean;
begin
  if v_actor is null or not public.rbac_has_permission(v_actor, 'permissions.manage') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  select * into v_role from public.roles where slug = p_role_slug and is_active;
  if not found then
    raise exception using errcode = 'P0002', message = 'ROLE_NOT_FOUND';
  end if;
  if v_role.slug = 'super_admin' or v_role.slug = 'restricted' then
    raise exception using errcode = '42501', message = 'SYSTEM_ROLE_PROTECTED';
  end if;
  if exists (
    select 1
    from unnest(coalesce(p_permission_slugs, '{}'::text[])) requested(slug)
    left join public.permissions p on p.slug = requested.slug
    where p.id is null
  ) then
    raise exception using errcode = 'P0002', message = 'PERMISSION_NOT_FOUND';
  end if;

  select exists (
    select 1
    from unnest(coalesce(p_permission_slugs, '{}'::text[])) requested(slug)
    where requested.slug in (
      'roles.create', 'roles.edit', 'roles.delete', 'roles.assign_admin',
      'roles.assign_super_admin', 'roles.assign_custom', 'permissions.manage'
    )
  ) into v_blocked_permission;
  if v_blocked_permission then
    raise exception using errcode = '42501', message = 'PRIVILEGED_PERMISSION_PROTECTED';
  end if;

  delete from public.role_permissions rp where rp.role_id = v_role.id;
  insert into public.role_permissions (role_id, permission_id)
  select v_role.id, p.id
  from public.permissions p
  where p.slug = any(coalesce(p_permission_slugs, '{}'::text[]))
  on conflict do nothing;

  perform public.write_audit_event(
    v_actor, 'ROLE_PERMISSIONS_CHANGED', 'ROLE', v_role.slug,
    jsonb_build_object('permissions', coalesce(p_permission_slugs, '{}'::text[]))
  );
end;
$$;

create or replace function public.role_management_role_history(p_user uuid)
returns table (
  id uuid,
  previous_role text,
  new_role text,
  expires_at timestamptz,
  action text,
  performed_by uuid,
  reason text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null
     or (auth.uid() <> p_user
       and not public.has_permission('roles.view')
       and not public.has_permission('audit.view')) then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  return query
  select l.id, l.previous_role, l.new_role, l.expires_at, l.action, l.performed_by, l.reason, l.created_at
  from public.role_assignment_logs l
  where l.target_user_id_snapshot = p_user
  order by l.created_at desc
  limit 100;
end;
$$;

create or replace function public.role_management_audit(p_page integer default 1, p_limit integer default 50)
returns table (
  id uuid,
  actor_id uuid,
  action text,
  target_type text,
  target_id text,
  metadata jsonb,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_page integer := least(greatest(coalesce(p_page, 1), 1), 10000);
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  if auth.uid() is null or not public.has_permission('audit.view') then
    raise exception using errcode = '42501', message = 'FORBIDDEN';
  end if;
  return query
  select a.id, a.actor_id, a.action, a.target_type, a.target_id, a.metadata, a.created_at
  from public.audit_events a
  order by a.created_at desc
  limit v_limit offset (v_page - 1) * v_limit;
end;
$$;

create or replace function public.role_management_bootstrap_super_admin(p_email text, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_target uuid;
  v_role public.roles;
  v_old_role text;
begin
  if p_email is null or char_length(btrim(p_email)) < 3
     or p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then
    raise exception using errcode = '22023', message = 'INVALID_BOOTSTRAP_INPUT';
  end if;
  perform pg_advisory_xact_lock(82021, 28001);
  if exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where r.slug = 'super_admin' and ur.is_active
      and (ur.expires_at is null or ur.expires_at > now())
  ) then
    raise exception using errcode = '42501', message = 'SUPER_ADMIN_ALREADY_EXISTS';
  end if;
  select u.id into v_target
  from auth.users u
  where lower(u.email) = lower(btrim(p_email))
    and u.email_confirmed_at is not null;
  if v_target is null then
    raise exception using errcode = 'P0002', message = 'VERIFIED_USER_NOT_FOUND';
  end if;

  select * into v_role from public.roles where slug = 'super_admin' and is_active;
  select r.slug into v_old_role
  from public.user_roles ur join public.roles r on r.id = ur.role_id
  where ur.user_id = v_target;
  if v_old_role is null then
    raise exception using errcode = 'P0002', message = 'USER_ROLE_NOT_FOUND';
  end if;

  update public.user_roles
  set role_id = v_role.id,
      role = 'ADMINISTRATOR',
      is_active = true,
      expires_at = null,
      granted_at = now(),
      granted_by = null,
      updated_at = now()
  where user_id = v_target;

  insert into public.role_assignment_logs (
    target_user_id, target_user_id_snapshot, previous_role, new_role,
    action, performed_by, reason
  )
  values (v_target, v_target, v_old_role, 'super_admin', 'BOOTSTRAPPED', null, btrim(p_reason));

  perform public.write_audit_event(
    null, 'SUPER_ADMIN_BOOTSTRAPPED', 'USER', v_target::text,
    jsonb_build_object('previous_role', v_old_role, 'reason', btrim(p_reason))
  );
  return v_target;
end;
$$;

create or replace function public.rbac_guard_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user uuid := auth.uid();
  v_permission text;
  v_allowed boolean := false;
begin
  if v_user is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if public.is_account_suspended(v_user) then
    raise exception using errcode = '42501', message = 'ACCOUNT_SUSPENDED';
  end if;

  v_permission := case tg_table_name
    when 'profiles' then 'member.profile'
    when 'user_interests' then 'member.profile'
    when 'communities' then 'member.communities'
    when 'community_memberships' then 'member.communities'
    when 'events' then 'member.events'
    when 'event_attendees' then 'member.events'
    when 'connection_requests' then 'member.connections'
    when 'blocks' then 'member.connections'
    when 'conversations' then 'member.messaging'
    when 'conversation_members' then 'member.messaging'
    when 'messages' then 'member.messaging'
    when 'reports' then 'member.report'
    when 'report_evidence' then 'member.report'
    when 'report_status_events' then 'member.report'
    when 'moderation_actions' then 'reports.manage'
    when 'moderation_notes' then 'reports.manage'
    else null
  end;

  if tg_table_name = 'account_restrictions' then
    v_permission := case
      when coalesce(new.kind, old.kind) = 'ACCOUNT' then 'users.suspend'
      else 'reports.manage'
    end;
  end if;

  if tg_table_name = 'messages' and tg_op = 'UPDATE' then
    v_allowed := (new.deleted_at is not null and public.rbac_has_permission(v_user, 'reports.manage'));
  end if;

  if v_permission is not null then
    v_allowed := v_allowed
      or public.rbac_has_permission(v_user, v_permission)
      or (tg_table_name = 'profiles'
        and (public.rbac_has_permission(v_user, 'users.edit')
          or public.rbac_has_permission(v_user, 'profiles.manage')))
      or (tg_table_name in ('reports', 'report_evidence', 'report_status_events')
        and public.rbac_has_permission(v_user, 'reports.manage'));
    if not v_allowed then
      raise exception using errcode = '42501', message = 'FORBIDDEN';
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists rbac_guard_write on public.profiles;
create trigger rbac_guard_write before insert or update or delete on public.profiles
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.user_interests;
create trigger rbac_guard_write before insert or update or delete on public.user_interests
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.communities;
create trigger rbac_guard_write before insert or update or delete on public.communities
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.community_memberships;
create trigger rbac_guard_write before insert or update or delete on public.community_memberships
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.events;
create trigger rbac_guard_write before insert or update or delete on public.events
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.event_attendees;
create trigger rbac_guard_write before insert or update or delete on public.event_attendees
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.connection_requests;
create trigger rbac_guard_write before insert or update or delete on public.connection_requests
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.blocks;
create trigger rbac_guard_write before insert or update or delete on public.blocks
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.conversations;
create trigger rbac_guard_write before insert or update or delete on public.conversations
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.conversation_members;
create trigger rbac_guard_write before insert or update or delete on public.conversation_members
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.messages;
create trigger rbac_guard_write before insert or update or delete on public.messages
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.reports;
create trigger rbac_guard_write before insert or update or delete on public.reports
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.report_evidence;
create trigger rbac_guard_write before insert or update or delete on public.report_evidence
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.report_status_events;
create trigger rbac_guard_write before insert or update or delete on public.report_status_events
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.moderation_actions;
create trigger rbac_guard_write before insert or update or delete on public.moderation_actions
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.moderation_notes;
create trigger rbac_guard_write before insert or update or delete on public.moderation_notes
  for each row execute function public.rbac_guard_write();
drop trigger if exists rbac_guard_write on public.account_restrictions;
create trigger rbac_guard_write before insert or update or delete on public.account_restrictions
  for each row execute function public.rbac_guard_write();

create or replace function public.is_moderator(p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.rbac_has_permission(p_user, 'reports.manage');
$$;

create or replace function public.is_administrator(p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.rbac_has_permission(p_user, 'users.suspend');
$$;

drop policy if exists "audit events: moderators only" on public.audit_events;
create policy "audit events: authorized read"
  on public.audit_events for select to authenticated
  using (public.has_permission('audit.view'));

drop policy if exists "account restrictions: own or moderator" on public.account_restrictions;
create policy "account restrictions: own or authorized manager"
  on public.account_restrictions for select to authenticated
  using (
    user_id = auth.uid()
    or (kind = 'MESSAGING' and public.has_permission('reports.manage'))
    or public.has_permission('users.suspend')
  );

revoke all on function public.rbac_has_permission(uuid, text) from public, anon, authenticated;
revoke all on function public.has_permission(text) from public, anon;
revoke all on function public.is_account_suspended(uuid) from public, anon, authenticated;
revoke all on function public.is_messaging_restricted(uuid) from public, anon, authenticated;
revoke all on function public.active_restriction(uuid, public.restriction_kind) from public, anon, authenticated;
revoke all on function public.get_my_rbac_context() from public, anon;
revoke all on function public.is_my_account_suspended() from public, anon;
revoke all on function public.is_my_messaging_restricted() from public, anon;
revoke all on function public.role_management_list_users(text, text, text, text, integer, integer) from public, anon;
revoke all on function public.role_management_assign_role(uuid, text, text, timestamptz) from public, anon;
revoke all on function public.role_management_set_account_status(uuid, text, text, timestamptz) from public, anon;
revoke all on function public.role_management_update_profile(uuid, text, text, text, text, text, text) from public, anon;
revoke all on function public.role_management_save_role(text, text, text, boolean, boolean) from public, anon;
revoke all on function public.role_management_save_permission(text, text, text, text) from public, anon;
revoke all on function public.role_management_delete_role(text) from public, anon;
revoke all on function public.role_management_set_permissions(text, text[]) from public, anon;
revoke all on function public.role_management_role_history(uuid) from public, anon;
revoke all on function public.role_management_audit(integer, integer) from public, anon;
revoke all on function public.role_management_bootstrap_super_admin(text, text) from public, anon, authenticated, service_role;
revoke all on function public.is_moderator(uuid) from public, anon, authenticated;
revoke all on function public.is_administrator(uuid) from public, anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.roles,
  public.permissions, public.role_permissions, public.user_roles,
  public.role_assignment_logs from anon, authenticated;

grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.get_my_rbac_context() to authenticated;
grant execute on function public.is_my_account_suspended() to authenticated;
grant execute on function public.is_my_messaging_restricted() to authenticated;
grant execute on function public.role_management_list_users(text, text, text, text, integer, integer) to authenticated;
grant execute on function public.role_management_assign_role(uuid, text, text, timestamptz) to authenticated;
grant execute on function public.role_management_set_account_status(uuid, text, text, timestamptz) to authenticated;
grant execute on function public.role_management_update_profile(uuid, text, text, text, text, text, text) to authenticated;
grant execute on function public.role_management_save_role(text, text, text, boolean, boolean) to authenticated;
grant execute on function public.role_management_save_permission(text, text, text, text) to authenticated;
grant execute on function public.role_management_delete_role(text) to authenticated;
grant execute on function public.role_management_set_permissions(text, text[]) to authenticated;
grant execute on function public.role_management_role_history(uuid) to authenticated;
grant execute on function public.role_management_audit(integer, integer) to authenticated;
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_full_name text := btrim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  v_country text := btrim(coalesce(new.raw_user_meta_data ->> 'country_of_residence', ''));
  v_city text := btrim(coalesce(new.raw_user_meta_data ->> 'city_of_residence', ''));
  v_member_role uuid;
begin
  select id into v_member_role from public.roles where slug = 'member' and is_active;

  insert into public.profiles (user_id, full_name, country_of_residence, city_of_residence)
  values (
    new.id,
    case when char_length(v_full_name) between 2 and 100 then v_full_name end,
    case when char_length(v_country) between 2 and 60 then v_country end,
    case when char_length(v_city) between 2 and 80 then v_city end
  )
  on conflict (user_id) do nothing;

  insert into public.user_roles (user_id, role, role_id)
  values (new.id, 'DIASPORA_MEMBER', v_member_role)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.rbac_guard_write() from public, anon, authenticated;

commit;
