-- Run as postgres in the Supabase SQL Editor after migrations 0001-0029.
-- The transaction is rolled back, so the fixed test accounts do not persist.

begin;

delete from public.audit_events
where target_id in (
  'a0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000002',
  'c0000000-0000-4000-8000-000000000003'
);
delete from public.role_assignment_logs
where target_user_id_snapshot in (
  'a0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000002',
  'c0000000-0000-4000-8000-000000000003'
);
delete from auth.users
where id in (
  'a0000000-0000-4000-8000-000000000001',
  'b0000000-0000-4000-8000-000000000002',
  'c0000000-0000-4000-8000-000000000003'
);

insert into auth.users (
  instance_id, id, aud, role, email, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    null,
    'a0000000-0000-4000-8000-000000000001',
    'authenticated', 'authenticated',
    'rbac-member@example.invalid', now(),
    '{"provider":"email","providers":["email"]}', '{"full_name":"RBAC Member"}', now(), now()
  ),
  (
    null,
    'b0000000-0000-4000-8000-000000000002',
    'authenticated', 'authenticated',
    'rbac-admin@example.invalid', now(),
    '{"provider":"email","providers":["email"]}', '{"full_name":"RBAC Admin"}', now(), now()
  ),
  (
    null,
    'c0000000-0000-4000-8000-000000000003',
    'authenticated', 'authenticated',
    'rbac-super-admin@example.invalid', now(),
    '{"provider":"email","providers":["email"]}', '{"full_name":"RBAC Super Admin"}', now(), now()
  );

update public.user_roles ur
set role_id = r.id, role = 'ADMINISTRATOR'
from public.roles r
where ur.user_id = 'b0000000-0000-4000-8000-000000000002'
  and r.slug = 'admin';
update public.user_roles ur
set role_id = r.id, role = 'ADMINISTRATOR'
from public.roles r
where ur.user_id = 'c0000000-0000-4000-8000-000000000003'
  and r.slug = 'super_admin';

set role authenticated;

select set_config(
  'request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated","aud":"authenticated"}',
  true
);
do $$
begin
  if public.has_permission('users.view') then
    raise exception 'FAIL: MEMBER received users.view';
  end if;
  if not public.has_permission('member.profile') then
    raise exception 'FAIL: MEMBER lost member.profile';
  end if;
  if exists (select 1 from public.roles) then
    raise exception 'FAIL: MEMBER read the role catalog';
  end if;
  begin
    perform public.role_management_overview();
    raise exception 'FAIL: MEMBER read the administration overview';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform 1 from public.role_management_active_restrictions();
    raise exception 'FAIL: MEMBER read account restrictions';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.user_roles set role = 'ADMINISTRATOR'
    where user_id = 'a0000000-0000-4000-8000-000000000001';
    raise exception 'FAIL: MEMBER directly changed their role';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

select set_config(
  'request.jwt.claims',
  '{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated","aud":"authenticated"}',
  true
);
do $$
declare
  v_result jsonb;
begin
  if not public.has_permission('users.view') then
    raise exception 'FAIL: ADMIN is missing users.view';
  end if;
  if public.has_permission('roles.assign_super_admin') then
    raise exception 'FAIL: ADMIN can assign SUPER_ADMIN';
  end if;

  begin
    perform public.role_management_assign_role(
      'b0000000-0000-4000-8000-000000000002',
      'moderator',
      'Self-role change test',
      null
    );
    raise exception 'FAIL: ADMIN changed their own role';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.role_management_assign_role(
      'c0000000-0000-4000-8000-000000000003',
      'super_admin',
      'Unauthorized escalation test',
      null
    );
    raise exception 'FAIL: ADMIN assigned SUPER_ADMIN';
  exception when insufficient_privilege then
    null;
  end;

  v_result := public.role_management_assign_role(
    'a0000000-0000-4000-8000-000000000001',
    'moderator',
    'Temporary moderation assignment',
    now() + interval '1 day'
  );
  if v_result ->> 'role' <> 'moderator' then
    raise exception 'FAIL: ADMIN could not assign a permitted moderator role';
  end if;

  v_result := public.role_management_assign_role(
    'a0000000-0000-4000-8000-000000000001',
    'member',
    'Return the test account to member',
    null
  );
  if v_result ->> 'role' <> 'member' then
    raise exception 'FAIL: ADMIN could not revoke the moderator role';
  end if;

  perform public.role_management_set_account_status(
    'a0000000-0000-4000-8000-000000000001',
    'SUSPENDED',
    'RBAC suspension test',
    null
  );

  if (public.role_management_overview() -> 'users' ->> 'suspended')::int < 0 then
    raise exception 'FAIL: overview returned an invalid suspension count';
  end if;
  if not exists (
    select 1
    from public.role_management_active_restrictions()
    where user_id = 'a0000000-0000-4000-8000-000000000001'
      and kind = 'ACCOUNT'
  ) then
    raise exception 'FAIL: ADMIN did not see the active account restriction';
  end if;

  begin
    update public.user_roles set role = 'MODERATOR'
    where user_id = 'a0000000-0000-4000-8000-000000000001';
    raise exception 'FAIL: ADMIN directly changed a role';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.role_assignment_logs set reason = 'tampered';
    raise exception 'FAIL: ADMIN changed role-assignment history';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.audit_events set action = 'TAMPERED';
    raise exception 'FAIL: ADMIN changed audit history';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

select set_config(
  'request.jwt.claims',
  '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated","aud":"authenticated"}',
  true
);
do $$
declare
  v_context jsonb;
begin
  v_context := public.get_my_rbac_context();
  if v_context ->> 'accountStatus' <> 'SUSPENDED' then
    raise exception 'FAIL: suspended status did not take effect immediately';
  end if;
  if jsonb_array_length(v_context -> 'permissions') <> 0 then
    raise exception 'FAIL: suspended account retained permissions';
  end if;
  if not public.is_my_account_suspended() or not public.is_my_messaging_restricted() then
    raise exception 'FAIL: own-account restriction checks returned the wrong status';
  end if;
  begin
    perform public.is_account_suspended('b0000000-0000-4000-8000-000000000002');
    raise exception 'FAIL: authenticated user queried another account restriction';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.profiles set full_name = 'Blocked profile update'
    where user_id = 'a0000000-0000-4000-8000-000000000001';
    raise exception 'FAIL: suspended account wrote directly to profiles';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

select set_config(
  'request.jwt.claims',
  '{"sub":"c0000000-0000-4000-8000-000000000003","role":"authenticated","aud":"authenticated"}',
  true
);
do $$
begin
  if not public.has_permission('permissions.manage') then
    raise exception 'FAIL: SUPER_ADMIN is missing permissions.manage';
  end if;
  begin
    perform public.role_management_set_permissions('admin', array['roles.assign_super_admin']);
    raise exception 'FAIL: a privileged permission was granted to ADMIN';
  exception when insufficient_privilege then
    null;
  end;
  perform public.role_management_assign_role(
    'b0000000-0000-4000-8000-000000000002',
    'super_admin',
    'Authorized Super Admin assignment',
    null
  );
end
$$;

reset role;
select 'RBAC database policy tests passed' as result;
rollback;
