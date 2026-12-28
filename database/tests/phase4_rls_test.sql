-- =============================================================================
-- Phase 4 — Row Level Security and membership workflow test
-- =============================================================================
--
-- What this script does
--   It makes two fake accounts in auth.users: A (the owner) and B (the other
--   member). The Phase 3 sign-up trigger gives each one a profile. The script
--   then runs the Phase 4 checks as each account, with the same database role
--   and JWT claims that the API uses. Every check writes one row to a result
--   table. The last grid shows PASS or FAIL for each check.
--
-- Requirements
--   * Migrations 0001-0012 and both seeds are applied.
--   * Run the whole file once, in the Supabase SQL editor, or in psql as the
--     database owner. It needs the postgres role to write auth.users and to
--     switch role. The API cannot run this script.
--
-- Effect on the database
--   The script deletes both accounts and every community it made, at the end.
--   Nothing stays behind. The accounts have a confirmed email and no password,
--   so nobody can sign in as them.
--
-- How to read the result
--   "expected" is a LIKE pattern. So "permission denied%" matches the full
--   Postgres message, and "ALREADY_MEMBER" must match exactly.
--
-- What two accounts cannot cover
--   * ORGANISER removing another ORGANISER needs a third account. Both
--     accounts here are never organisers of the same community.
--
-- =============================================================================

-- ------------------------------------------------------------ 0. Guard

do $$
begin
  if current_user not in ('postgres', 'supabase_admin') then
    raise exception
      'Run this script as the database owner. Current role: %', current_user;
  end if;

  if not exists (select 1 from public.community_categories) then
    raise exception
      'Apply migrations 0001-0012 and seeds/0002_community_categories.sql first.';
  end if;
end
$$;

-- ------------------------------------------- 1. Clean an earlier run first

delete from public.communities c
 where c.created_by in (
   select u.id from auth.users u
    where u.email like 'phase4-rls-test-%@example.invalid'
 );

delete from auth.users u
 where u.email like 'phase4-rls-test-%@example.invalid';

drop table if exists pg_temp.phase4_results;
create temp table phase4_results (
  seq serial,
  section text not null,
  test text not null,
  expected text not null,
  actual text not null,
  result text not null
);

drop table if exists pg_temp.phase4_test_ids;
create temp table phase4_test_ids (
  test_key text primary key,
  test_value uuid not null
);

-- The helpers are security definer so a call from the authenticated role can
-- still write the result rows. They are dropped again in section 12.

create or replace function public.phase4_expect(
  p_section text,
  p_test text,
  p_expected text,
  p_actual text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into pg_temp.phase4_results (section, test, expected, actual, result)
  values (
    p_section,
    p_test,
    p_expected,
    coalesce(p_actual, '<null>'),
    case
      when coalesce(p_actual, '<null>') like p_expected then 'PASS'
      else 'FAIL'
    end
  );
end;
$$;

create or replace function public.phase4_set(p_name text, p_value uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into pg_temp.phase4_test_ids (test_key, test_value)
  values (p_name, p_value)
  on conflict (test_key) do update set test_value = excluded.test_value;
$$;

create or replace function public.phase4_get(p_name text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select test_value from pg_temp.phase4_test_ids where test_key = p_name;
$$;

grant execute on function public.phase4_expect(text, text, text, text) to authenticated;
grant execute on function public.phase4_set(text, uuid) to authenticated;
grant execute on function public.phase4_get(text) to authenticated;

-- ------------------------------------------------------- 2. Fake accounts

-- A and B only exist inside this test. No password: the script fakes the JWT.
insert into auth.users (
  instance_id, id, aud, role, email, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    'a0000000-0000-4000-8000-000000000001',
    'authenticated', 'authenticated',
    'phase4-rls-test-a@example.invalid', now(),
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"Test Owner A"}', now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'b0000000-0000-4000-8000-000000000002',
    'authenticated', 'authenticated',
    'phase4-rls-test-b@example.invalid', now(),
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"Test Member B"}', now(), now()
  );

update public.profiles
   set username = 'phase4_owner_a',
       full_name = 'Test Owner A',
       country_of_residence = 'Testland',
       city_of_residence = 'Test City',
       occupation = 'Community owner'
 where user_id = 'a0000000-0000-4000-8000-000000000001';

update public.profiles
   set username = 'phase4_member_b',
       full_name = 'Test Member B',
       country_of_residence = 'Testland',
       city_of_residence = 'Test City',
       occupation = 'Community member'
 where user_id = 'b0000000-0000-4000-8000-000000000002';

do $$
declare
  v_rows bigint;
begin
  perform public.phase4_set('A', 'a0000000-0000-4000-8000-000000000001');
  perform public.phase4_set('B', 'b0000000-0000-4000-8000-000000000002');

  select count(*) into v_rows
    from public.profiles
   where user_id in (
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-000000000002'
   );
  perform public.phase4_expect('1. Setup', 'T01 sign-up trigger made two profiles', '2', v_rows::text);

  select count(*) into v_rows
    from public.user_roles
   where user_id in (
     'a0000000-0000-4000-8000-000000000001',
     'b0000000-0000-4000-8000-000000000002'
   )
     and role = 'DIASPORA_MEMBER';
  perform public.phase4_expect('1. Setup', 'T02 both accounts have the member role', '2', v_rows::text);
end
$$;

-- ------------------------------------- 3. Calls without a signed-in user

set role authenticated;
select set_config('request.jwt.claims', '', false);

do $$
declare
  v_c public.communities;
begin
  begin
    v_c := public.create_community(
      'Phase 4 Token Test', 'A community without a token.',
      'Testland', 'Test City', 'students', 'PUBLIC', 'OPEN');
    perform public.phase4_expect('2. No token', 'T03 create_community needs a token', 'AUTH_REQUIRED', 'no error');
  exception when others then
    perform public.phase4_expect('2. No token', 'T03 create_community needs a token', 'AUTH_REQUIRED', sqlerrm);
  end;

  begin
    perform public.join_community('00000000-0000-4000-8000-00000000dead');
    perform public.phase4_expect('2. No token', 'T04 join_community needs a token', 'AUTH_REQUIRED', 'no error');
  exception when others then
    perform public.phase4_expect('2. No token', 'T04 join_community needs a token', 'AUTH_REQUIRED', sqlerrm);
  end;
end
$$;

-- ------------------------------------------------ 4. Owner A makes rows

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', 'a0000000-0000-4000-8000-000000000001',
    'role', 'authenticated',
    'aud', 'authenticated'
  )::text,
  false
);

do $$
declare
  v_a uuid := 'a0000000-0000-4000-8000-000000000001';
  v_c1 public.communities;
  v_c2 public.communities;
  v_c3 public.communities;
  v_m public.community_memberships;
  v_rows bigint;
begin
  -- C1: public and open.
  v_c1 := public.create_community(
    'Phase 4 Test Public',
    'Test community that anyone may join.',
    'Testland', 'Test City', 'students', 'PUBLIC', 'OPEN');
  perform public.phase4_set('C1', v_c1.id);

  perform public.phase4_expect('3. Owner A', 'T05 C1 is PUBLIC', 'PUBLIC', v_c1.visibility::text);
  perform public.phase4_expect('3. Owner A', 'T06 C1 is OPEN', 'OPEN', v_c1.join_policy::text);
  perform public.phase4_expect('3. Owner A', 'T07 C1 starts with one member', '1', v_c1.member_count::text);
  perform public.phase4_expect('3. Owner A', 'T08 C1 slug comes from the name', 'phase-4-test-public', v_c1.slug);

  select * into v_m
    from public.community_memberships
   where community_id = v_c1.id and user_id = v_a;
  perform public.phase4_expect('3. Owner A', 'T09 A is OWNER of C1', 'OWNER', v_m.role::text);
  perform public.phase4_expect('3. Owner A', 'T10 A is APPROVED in C1', 'APPROVED', v_m.status::text);

  -- C2: private with a request queue.
  v_c2 := public.create_community(
    'Phase 4 Test Private',
    'Unlisted community with a request queue.',
    'Testland', 'Test City', 'professional', 'PRIVATE', 'APPROVAL');
  perform public.phase4_set('C2', v_c2.id);
  perform public.phase4_expect('3. Owner A', 'T11 C2 is PRIVATE', 'PRIVATE', v_c2.visibility::text);

  -- C3: private but the door is open.
  v_c3 := public.create_community(
    'Phase 4 Test Unlisted',
    'Unlisted community with an open door.',
    'Testland', 'Test City', 'social-cultural', 'PRIVATE', 'OPEN');
  perform public.phase4_set('C3', v_c3.id);
  perform public.phase4_expect('3. Owner A', 'T12 C3 has no approved member but A', '1', v_c3.member_count::text);

  -- A second community with the same name must fail.
  begin
    v_c1 := public.create_community(
      'Phase 4 Test Public',
      'One community with this name is enough.',
      'Testland', 'Test City', 'students', 'PUBLIC', 'OPEN');
    perform public.phase4_expect('3. Owner A', 'T13 duplicate name is refused', '%communities_name_unique%', 'no error');
  exception when others then
    perform public.phase4_expect('3. Owner A', 'T13 duplicate name is refused', '%communities_name_unique%', sqlerrm);
  end;

  -- The failed call may have touched v_c1, so read it again.
  select * into v_c1 from public.communities where slug = 'phase-4-test-public';

  -- A manager may edit a community through the granted columns.
  update public.communities
     set description = 'Test community that anyone may join. Edited by A.'
   where id = v_c1.id;
  get diagnostics v_rows = row_count;
  perform public.phase4_expect('3. Owner A', 'T14 owner may edit a community', '1', v_rows::text);
end
$$;

-- -------------------------------------- 5. Direct writes must be refused

do $$
declare
  v_a uuid := 'a0000000-0000-4000-8000-000000000001';
  v_c1 uuid := public.phase4_get('C1');
  v_rows bigint;
begin
  begin
    insert into public.communities (name, slug, description, country, city, category, created_by)
    values ('Phase 4 Direct Test', 'phase-4-direct-test', 'This insert must be refused.',
            'Testland', 'Test City', 'other', v_a);
    perform public.phase4_expect('4. Direct writes', 'T15 direct community insert refused', 'permission denied%', 'no error');
  exception when others then
    perform public.phase4_expect('4. Direct writes', 'T15 direct community insert refused', 'permission denied%', sqlerrm);
  end;

  begin
    update public.communities set member_count = 999 where id = v_c1;
    perform public.phase4_expect('4. Direct writes', 'T16 client cannot write member_count', 'permission denied%', 'no error');
  exception when others then
    perform public.phase4_expect('4. Direct writes', 'T16 client cannot write member_count', 'permission denied%', sqlerrm);
  end;

  begin
    update public.communities set slug = 'stolen-slug' where id = v_c1;
    perform public.phase4_expect('4. Direct writes', 'T17 client cannot write slug', 'permission denied%', 'no error');
  exception when others then
    perform public.phase4_expect('4. Direct writes', 'T17 client cannot write slug', 'permission denied%', sqlerrm);
  end;

  begin
    insert into public.community_memberships (community_id, user_id, role, status)
    values (v_c1, 'b0000000-0000-4000-8000-000000000002', 'MEMBER', 'APPROVED');
    perform public.phase4_expect('4. Direct writes', 'T18 direct membership insert refused', 'permission denied%', 'no error');
  exception when others then
    perform public.phase4_expect('4. Direct writes', 'T18 direct membership insert refused', 'permission denied%', sqlerrm);
  end;

  begin
    update public.community_memberships set status = 'APPROVED'
     where community_id = v_c1 and user_id = 'b0000000-0000-4000-8000-000000000002';
    perform public.phase4_expect('4. Direct writes', 'T19 direct membership update refused', 'permission denied%', 'no error');
  exception when others then
    perform public.phase4_expect('4. Direct writes', 'T19 direct membership update refused', 'permission denied%', sqlerrm);
  end;

  begin
    delete from public.communities where id = v_c1;
    perform public.phase4_expect('4. Direct writes', 'T20 client cannot delete a community', 'permission denied%', 'no error');
  exception when others then
    perform public.phase4_expect('4. Direct writes', 'T20 client cannot delete a community', 'permission denied%', sqlerrm);
  end;
end
$$;

-- --------------------------------------------- 6. Member B reads and joins

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', 'b0000000-0000-4000-8000-000000000002',
    'role', 'authenticated',
    'aud', 'authenticated'
  )::text,
  false
);

do $$
declare
  v_b uuid := 'b0000000-0000-4000-8000-000000000002';
  v_c1 uuid := public.phase4_get('C1');
  v_c2 uuid := public.phase4_get('C2');
  v_c3 uuid := public.phase4_get('C3');
  v_m public.community_memberships;
  v_own uuid;
  v_rows bigint;
begin
  -- Reads.
  select count(*) into v_rows from public.communities where id = v_c2;
  perform public.phase4_expect('5. Member B', 'T21 B reads a private community by link', '1', v_rows::text);

  select count(*) into v_rows from public.community_memberships;
  perform public.phase4_expect('5. Member B', 'T22 B sees no membership rows yet', '0', v_rows::text);

  update public.communities
     set description = 'Changed by B, who is not a manager.'
   where id = v_c2;
  get diagnostics v_rows = row_count;
  perform public.phase4_expect('5. Member B', 'T23 non-manager update changes 0 rows', '0', v_rows::text);

  -- Joins.
  v_m := public.join_community(v_c1);
  perform public.phase4_set('B_C1', v_m.id);
  perform public.phase4_expect('6. Join', 'T24 B joins an OPEN community at once', 'APPROVED', v_m.status::text);

  begin
    perform public.join_community(v_c1);
    perform public.phase4_expect('6. Join', 'T25 a second join is refused', 'ALREADY_MEMBER', 'no error');
  exception when others then
    perform public.phase4_expect('6. Join', 'T25 a second join is refused', 'ALREADY_MEMBER', sqlerrm);
  end;

  v_m := public.join_community(v_c2);
  perform public.phase4_set('B_C2', v_m.id);
  perform public.phase4_expect('6. Join', 'T26 B requests an APPROVAL community', 'PENDING', v_m.status::text);

  begin
    perform public.join_community(v_c2);
    perform public.phase4_expect('6. Join', 'T27 a second request is refused', 'ALREADY_REQUESTED', 'no error');
  exception when others then
    perform public.phase4_expect('6. Join', 'T27 a second request is refused', 'ALREADY_REQUESTED', sqlerrm);
  end;

  begin
    perform public.join_community('00000000-0000-4000-8000-00000000dead');
    perform public.phase4_expect('6. Join', 'T28 unknown community is refused', 'COMMUNITY_NOT_FOUND', 'no error');
  exception when others then
    perform public.phase4_expect('6. Join', 'T28 unknown community is refused', 'COMMUNITY_NOT_FOUND', sqlerrm);
  end;

  select member_count into v_rows from public.communities where id = v_c2;
  perform public.phase4_expect('6. Join', 'T29 a pending request is not counted', '1', v_rows::text);

  select count(*) into v_rows from public.community_memberships where user_id = v_b;
  perform public.phase4_expect('6. Join', 'T30 B reads only her own two rows', '2', v_rows::text);

  -- B may not review her own request.
  select id into v_own from public.community_memberships where community_id = v_c2 and user_id = v_b;
  begin
    perform public.review_membership(v_c2, v_own, 'APPROVED');
    perform public.phase4_expect('7. Refusals', 'T31 B cannot review her own request', 'FORBIDDEN', 'no error');
  exception when others then
    perform public.phase4_expect('7. Refusals', 'T31 B cannot review her own request', 'FORBIDDEN', sqlerrm);
  end;

  -- B may not read the member list of a private community she is not in.
  begin
    select count(*) into v_rows from public.list_community_members(v_c3, 'APPROVED', null, 20, 0);
    perform public.phase4_expect('7. Refusals', 'T32 outsider cannot read a private member list', 'FORBIDDEN', v_rows::text);
  exception when others then
    perform public.phase4_expect('7. Refusals', 'T32 outsider cannot read a private member list', 'FORBIDDEN', sqlerrm);
  end;

  -- B may not read the request queue of any community.
  begin
    select count(*) into v_rows from public.list_community_members(v_c2, 'PENDING', null, 20, 0);
    perform public.phase4_expect('7. Refusals', 'T33 member cannot read the request queue', 'FORBIDDEN', v_rows::text);
  exception when others then
    perform public.phase4_expect('7. Refusals', 'T33 member cannot read the request queue', 'FORBIDDEN', sqlerrm);
  end;

  begin
    select count(*) into v_rows from public.community_membership_counts(v_c2);
    perform public.phase4_expect('7. Refusals', 'T34 member cannot read the counts', 'FORBIDDEN', v_rows::text);
  exception when others then
    perform public.phase4_expect('7. Refusals', 'T34 member cannot read the counts', 'FORBIDDEN', sqlerrm);
  end;
end
$$;

-- ------------------------------------------- 7. Owner A reviews the request

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', 'a0000000-0000-4000-8000-000000000001',
    'role', 'authenticated',
    'aud', 'authenticated'
  )::text,
  false
);

do $$
declare
  v_a uuid := 'a0000000-0000-4000-8000-000000000001';
  v_b uuid := 'b0000000-0000-4000-8000-000000000002';
  v_c2 uuid := public.phase4_get('C2');
  v_c3 uuid := public.phase4_get('C3');
  v_pending uuid;
  v_approved uuid;
  v_own uuid;
  v_m public.community_memberships;
  v_rows bigint;
  v_approved_n bigint;
  v_pending_n bigint;
begin
  select membership_id into v_pending
    from public.list_community_members(v_c2, 'PENDING', null, 50, 0)
   where user_id = v_b;
  perform public.phase4_expect(
    '8. Review', 'T35 owner sees the pending request', '1',
    case when v_pending is null then '0' else '1' end);

  begin
    v_m := public.review_membership(v_c2, v_pending, 'APPROVED');
    perform public.phase4_expect('8. Review', 'T36 owner approves the request', 'APPROVED', v_m.status::text);
    perform public.phase4_set('B_C2', v_m.id);
  exception when others then
    perform public.phase4_expect('8. Review', 'T36 owner approves the request', 'APPROVED', sqlerrm);
  end;

  select member_count into v_rows from public.communities where id = v_c2;
  perform public.phase4_expect('8. Review', 'T37 approval raises member_count', '2', v_rows::text);

  begin
    perform public.review_membership(v_c2, v_pending, 'REJECTED');
    perform public.phase4_expect('8. Review', 'T38 a second decision is refused', 'ALREADY_REVIEWED', 'no error');
  exception when others then
    perform public.phase4_expect('8. Review', 'T38 a second decision is refused', 'ALREADY_REVIEWED', sqlerrm);
  end;

  begin
    perform public.review_membership(v_c2, v_pending, 'LEFT');
    perform public.phase4_expect('8. Review', 'T39 only APPROVED or REJECTED is accepted', 'INVALID_DECISION', 'no error');
  exception when others then
    perform public.phase4_expect('8. Review', 'T39 only APPROVED or REJECTED is accepted', 'INVALID_DECISION', sqlerrm);
  end;

  begin
    perform public.review_membership(v_c2, '00000000-0000-4000-8000-00000000beef', 'APPROVED');
    perform public.phase4_expect('8. Review', 'T40 unknown membership is refused', 'MEMBERSHIP_NOT_FOUND', 'no error');
  exception when others then
    perform public.phase4_expect('8. Review', 'T40 unknown membership is refused', 'MEMBERSHIP_NOT_FOUND', sqlerrm);
  end;

  -- Even the owner reads only her own row from the memberships table.
  select count(*) into v_rows from public.community_memberships where community_id = v_c2;
  perform public.phase4_expect('8. Review', 'T41 owner still sees one own row', '1', v_rows::text);

  -- The member list and the counts come from the functions.
  select count(*) into v_rows
    from public.list_community_members(v_c2, 'APPROVED', null, 50, 0);
  perform public.phase4_expect('8. Review', 'T42 approved list has two members', '2', v_rows::text);

  select count(*) into v_rows
    from public.list_community_members(v_c2, 'PENDING', null, 50, 0);
  perform public.phase4_expect('8. Review', 'T43 request queue is empty', '0', v_rows::text);

  select membership_id into v_approved
    from public.list_community_members(v_c2, 'APPROVED', null, 50, 0)
   where user_id = v_b;
  perform public.phase4_expect(
    '8. Review', 'T44 member list gives the membership id', '1',
    case when v_approved is null then '0' else '1' end);

  select c.approved, c.pending into v_approved_n, v_pending_n
    from public.community_membership_counts(v_c2) c;
  perform public.phase4_expect('8. Review', 'T45 counts say two approved', '2', v_approved_n::text);
  perform public.phase4_expect('8. Review', 'T46 counts say no pending', '0', v_pending_n::text);

  -- A search filter must not widen the list.
  select count(*) into v_rows
    from public.list_community_members(v_c2, 'APPROVED', 'Nobody Here', 50, 0);
  perform public.phase4_expect('8. Review', 'T47 search filter narrows the list', '0', v_rows::text);

  -- The public profile list hides private communities.
  select count(*) into v_rows
    from public.list_public_community_memberships(v_b);
  perform public.phase4_expect('8. Review', 'T48 public profile list hides private rows', '1', v_rows::text);

  -- Roles.
  begin
    v_m := public.set_member_role(v_c2, v_approved, 'ORGANISER');
    perform public.phase4_expect('9. Roles', 'T49 owner names an organiser', 'ORGANISER', v_m.role::text);
  exception when others then
    perform public.phase4_expect('9. Roles', 'T49 owner names an organiser', 'ORGANISER', sqlerrm);
  end;

  begin
    perform public.set_member_role(v_c2, v_approved, 'OWNER');
    perform public.phase4_expect('9. Roles', 'T50 OWNER is not assignable', 'USE_TRANSFER', 'no error');
  exception when others then
    perform public.phase4_expect('9. Roles', 'T50 OWNER is not assignable', 'USE_TRANSFER', sqlerrm);
  end;

  select id into v_own from public.community_memberships where community_id = v_c2 and user_id = v_a;
  begin
    perform public.set_member_role(v_c2, v_own, 'MEMBER');
    perform public.phase4_expect('9. Roles', 'T51 owner cannot change her own role', 'CANNOT_CHANGE_OWNER', 'no error');
  exception when others then
    perform public.phase4_expect('9. Roles', 'T51 owner cannot change her own role', 'CANNOT_CHANGE_OWNER', sqlerrm);
  end;

  begin
    perform public.set_member_role(v_c2, '00000000-0000-4000-8000-00000000beef', 'MEMBER');
    perform public.phase4_expect('9. Roles', 'T52 unknown membership is refused', 'MEMBERSHIP_NOT_FOUND', 'no error');
  exception when others then
    perform public.phase4_expect('9. Roles', 'T52 unknown membership is refused', 'MEMBERSHIP_NOT_FOUND', sqlerrm);
  end;

  -- Storage helpers, owner side.
  perform public.phase4_expect('9. Roles', 'T53 owner manages the C2 folder', 'true',
    public.can_manage_community_folder(v_c2::text)::text);
  perform public.phase4_expect('9. Roles', 'T54 owner manages the C3 folder', 'true',
    public.can_manage_community_folder(v_c3::text)::text);
  perform public.phase4_expect('9. Roles', 'T55 a malformed folder is refused', 'false',
    public.can_manage_community_folder('not-a-uuid')::text);
  perform public.phase4_expect('9. Roles', 'T56 a null folder is refused', 'false',
    public.can_manage_community_folder(null)::text);
end
$$;

-- --------------------------------- 8. Member B tests her own role's limits

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', 'b0000000-0000-4000-8000-000000000002',
    'role', 'authenticated',
    'aud', 'authenticated'
  )::text,
  false
);

do $$
declare
  v_a uuid := 'a0000000-0000-4000-8000-000000000001';
  v_b uuid := 'b0000000-0000-4000-8000-000000000002';
  v_c1 uuid := public.phase4_get('C1');
  v_c2 uuid := public.phase4_get('C2');
  v_c3 uuid := public.phase4_get('C3');
  v_own uuid;
  v_owner_membership uuid;
  v_m public.community_memberships;
  v_rows bigint;
begin
  select id into v_own from public.community_memberships where community_id = v_c2 and user_id = v_b;
  select membership_id into v_owner_membership
    from public.list_community_members(v_c2, 'APPROVED', null, 50, 0)
   where user_id = v_a;

  perform public.phase4_expect('10. Organiser B', 'T57 B is a member of C2', 'true',
    public.is_community_member(v_c2)::text);

  select count(*) into v_rows from public.list_community_members(v_c2, 'APPROVED', null, 50, 0);
  perform public.phase4_expect('10. Organiser B', 'T58 organiser reads the member list', '2', v_rows::text);

  begin
    perform public.remove_community_member(v_c2, v_own);
    perform public.phase4_expect('10. Organiser B', 'T59 an organiser cannot remove herself', 'USE_LEAVE', 'no error');
  exception when others then
    perform public.phase4_expect('10. Organiser B', 'T59 an organiser cannot remove herself', 'USE_LEAVE', sqlerrm);
  end;

  begin
    perform public.remove_community_member(v_c2, v_owner_membership);
    perform public.phase4_expect('10. Organiser B', 'T60 nobody removes the owner', 'CANNOT_REMOVE_OWNER', 'no error');
  exception when others then
    perform public.phase4_expect('10. Organiser B', 'T60 nobody removes the owner', 'CANNOT_REMOVE_OWNER', sqlerrm);
  end;

  begin
    perform public.set_member_role(v_c2, v_owner_membership, 'MEMBER');
    perform public.phase4_expect('10. Organiser B', 'T61 organiser cannot change a role', 'FORBIDDEN', 'no error');
  exception when others then
    perform public.phase4_expect('10. Organiser B', 'T61 organiser cannot change a role', 'FORBIDDEN', sqlerrm);
  end;

  begin
    perform public.transfer_community_ownership(v_c2, v_b);
    perform public.phase4_expect('10. Organiser B', 'T62 organiser cannot take ownership', 'FORBIDDEN', 'no error');
  exception when others then
    perform public.phase4_expect('10. Organiser B', 'T62 organiser cannot take ownership', 'FORBIDDEN', sqlerrm);
  end;

  -- An organiser may review other requests, but never her own row.
  begin
    perform public.review_membership(v_c2, v_own, 'REJECTED');
    perform public.phase4_expect('10. Organiser B', 'T63 organiser cannot review her own row', 'CANNOT_REVIEW_OWN', 'no error');
  exception when others then
    perform public.phase4_expect('10. Organiser B', 'T63 organiser cannot review her own row', 'CANNOT_REVIEW_OWN', sqlerrm);
  end;

  -- C1 leave and rejoin.
  begin
    v_m := public.leave_community(v_c1);
    perform public.phase4_expect('11. Leave', 'T64 member leaves an open community', 'LEFT', v_m.status::text);
  exception when others then
    perform public.phase4_expect('11. Leave', 'T64 member leaves an open community', 'LEFT', sqlerrm);
  end;

  select count(*) into v_rows from public.communities where id = v_c1;
  perform public.phase4_expect('11. Leave', 'T65 C1 is still readable after the leave', '1', v_rows::text);

  begin
    perform public.leave_community(v_c1);
    perform public.phase4_expect('11. Leave', 'T66 a second leave is refused', 'NOT_A_MEMBER', 'no error');
  exception when others then
    perform public.phase4_expect('11. Leave', 'T66 a second leave is refused', 'NOT_A_MEMBER', sqlerrm);
  end;

  begin
    v_m := public.join_community(v_c1);
    perform public.phase4_expect('11. Leave', 'T67 B joins C1 again', 'APPROVED', v_m.status::text);
  exception when others then
    perform public.phase4_expect('11. Leave', 'T67 B joins C1 again', 'APPROVED', sqlerrm);
  end;

  -- Storage helpers, outsider side. B is an organiser of C2, so C3 is the
  -- community that B has no rights in.
  perform public.phase4_expect('11. Leave', 'T68 outsider cannot manage the C3 folder', 'false',
    public.can_manage_community_folder(v_c3::text)::text);
  perform public.phase4_expect('11. Leave', 'T69 outsider cannot read the C3 folder', 'false',
    public.can_view_community_folder(v_c3::text)::text);
end
$$;

-- -------------------------------- 9. Owner A removes B and transfers C1

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', 'a0000000-0000-4000-8000-000000000001',
    'role', 'authenticated',
    'aud', 'authenticated'
  )::text,
  false
);

do $$
declare
  v_a uuid := 'a0000000-0000-4000-8000-000000000001';
  v_b uuid := 'b0000000-0000-4000-8000-000000000002';
  v_c1 uuid := public.phase4_get('C1');
  v_c2 uuid := public.phase4_get('C2');
  v_own uuid;
  v_b_membership uuid;
  v_m public.community_memberships;
  v_rows bigint;
begin
  select id into v_own from public.community_memberships where community_id = v_c2 and user_id = v_a;
  select membership_id into v_b_membership
    from public.list_community_members(v_c2, 'APPROVED', null, 50, 0)
   where user_id = v_b;

  begin
    v_m := public.remove_community_member(v_c2, v_b_membership);
    perform public.phase4_expect('12. Remove', 'T70 owner removes the member', 'REMOVED', v_m.status::text);
  exception when others then
    perform public.phase4_expect('12. Remove', 'T70 owner removes the member', 'REMOVED', sqlerrm);
  end;

  select member_count into v_rows from public.communities where id = v_c2;
  perform public.phase4_expect('12. Remove', 'T71 removal lowers member_count', '1', v_rows::text);

  begin
    perform public.remove_community_member(v_c2, v_own);
    perform public.phase4_expect('12. Remove', 'T72 nobody removes the owner', 'CANNOT_REMOVE_OWNER', 'no error');
  exception when others then
    perform public.phase4_expect('12. Remove', 'T72 nobody removes the owner', 'CANNOT_REMOVE_OWNER', sqlerrm);
  end;

  begin
    perform public.remove_community_member(v_c2, v_b_membership);
    perform public.phase4_expect('12. Remove', 'T73 a second removal is refused', 'NOT_A_MEMBER', 'no error');
  exception when others then
    perform public.phase4_expect('12. Remove', 'T73 a second removal is refused', 'NOT_A_MEMBER', sqlerrm);
  end;

  begin
    perform public.leave_community(v_c2);
    perform public.phase4_expect('13. Transfer', 'T74 the owner cannot leave', 'OWNER_MUST_TRANSFER', 'no error');
  exception when others then
    perform public.phase4_expect('13. Transfer', 'T74 the owner cannot leave', 'OWNER_MUST_TRANSFER', sqlerrm);
  end;

  begin
    perform public.transfer_community_ownership(v_c1, v_a);
    perform public.phase4_expect('13. Transfer', 'T75 transferring to herself is refused', 'ALREADY_OWNER', 'no error');
  exception when others then
    perform public.phase4_expect('13. Transfer', 'T75 transferring to herself is refused', 'ALREADY_OWNER', sqlerrm);
  end;

  begin
    perform public.transfer_community_ownership(v_c1, v_b);
    perform public.phase4_expect('13. Transfer', 'T76 owner hands C1 to B', 'no error', 'no error');
  exception when others then
    perform public.phase4_expect('13. Transfer', 'T76 owner hands C1 to B', 'no error', sqlerrm);
  end;

  select * into v_m from public.community_memberships where community_id = v_c1 and user_id = v_a;
  perform public.phase4_expect('13. Transfer', 'T77 the old owner stays as ORGANISER', 'ORGANISER', v_m.role::text);

  begin
    perform public.transfer_community_ownership(v_c1, v_b);
    perform public.phase4_expect('13. Transfer', 'T78 an organiser cannot transfer', 'FORBIDDEN', 'no error');
  exception when others then
    perform public.phase4_expect('13. Transfer', 'T78 an organiser cannot transfer', 'FORBIDDEN', sqlerrm);
  end;
end
$$;

-- --------------------- 10. New owner B gives C1 back and closes the queue

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', 'b0000000-0000-4000-8000-000000000002',
    'role', 'authenticated',
    'aud', 'authenticated'
  )::text,
  false
);

do $$
declare
  v_a uuid := 'a0000000-0000-4000-8000-000000000001';
  v_b uuid := 'b0000000-0000-4000-8000-000000000002';
  v_c1 uuid := public.phase4_get('C1');
  v_c2 uuid := public.phase4_get('C2');
  v_m public.community_memberships;
  v_rows bigint;
  v_approved int;
begin
  select * into v_m from public.community_memberships where community_id = v_c1 and user_id = v_b;
  perform public.phase4_expect('14. New owner B', 'T79 B is OWNER of C1', 'OWNER', v_m.role::text);
  perform public.phase4_expect('14. New owner B', 'T80 B manages the C1 folder', 'true',
    public.can_manage_community_folder(v_c1::text)::text);
  perform public.phase4_expect('14. New owner B', 'T81 member reads a public folder', 'true',
    public.can_view_community_folder(v_c1::text)::text);

  begin
    perform public.transfer_community_ownership(v_c1, v_a);
    perform public.phase4_expect('14. New owner B', 'T82 B gives C1 back to A', 'no error', 'no error');
  exception when others then
    perform public.phase4_expect('14. New owner B', 'T82 B gives C1 back to A', 'no error', sqlerrm);
  end;

  select * into v_m from public.community_memberships where community_id = v_c1 and user_id = v_b;
  perform public.phase4_expect('14. New owner B', 'T83 B is ORGANISER again', 'ORGANISER', v_m.role::text);

  begin
    perform public.transfer_community_ownership(v_c2, v_a);
    perform public.phase4_expect('14. New owner B', 'T84 outsider cannot transfer C2', 'FORBIDDEN', 'no error');
  exception when others then
    perform public.phase4_expect('14. New owner B', 'T84 outsider cannot transfer C2', 'FORBIDDEN', sqlerrm);
  end;

  -- B is no longer a member of C2.
  begin
    perform public.leave_community(v_c2);
    perform public.phase4_expect('15. Queue', 'T85 a removed member cannot leave again', 'NOT_A_MEMBER', 'no error');
  exception when others then
    perform public.phase4_expect('15. Queue', 'T85 a removed member cannot leave again', 'NOT_A_MEMBER', sqlerrm);
  end;

  -- Request again, then cancel.
  perform public.join_community(v_c2);
  perform public.phase4_expect('15. Queue', 'T86 a removed member may request again', 'PENDING',
    (select status::text from public.community_memberships where community_id = v_c2 and user_id = v_b));

  perform public.cancel_membership_request(v_c2);
  select count(*) into v_rows from public.community_memberships where community_id = v_c2 and user_id = v_b;
  perform public.phase4_expect('15. Queue', 'T87 cancel deletes the pending row', '0', v_rows::text);

  begin
    perform public.cancel_membership_request(v_c2);
    perform public.phase4_expect('15. Queue', 'T88 a second cancel is refused', 'NO_PENDING_REQUEST', 'no error');
  exception when others then
    perform public.phase4_expect('15. Queue', 'T88 a second cancel is refused', 'NO_PENDING_REQUEST', sqlerrm);
  end;

  perform public.phase4_expect('15. Queue', 'T89 B is not a member of C2', 'false',
    public.is_community_member(v_c2)::text);

  -- Discovery only counts public communities.
  select community_count into v_rows
    from public.list_community_countries()
   where country = 'Testland';
  perform public.phase4_expect('16. Discovery', 'T90 country lookup counts public communities', '1', v_rows::text);

  select community_count into v_rows
    from public.list_community_cities('Testland')
   where city = 'Test City';
  perform public.phase4_expect('16. Discovery', 'T91 city lookup counts public communities', '1', v_rows::text);

  select count(*) into v_rows
    from public.list_public_community_memberships(v_b);
  perform public.phase4_expect('16. Discovery', 'T92 public profile list shows one community', '1', v_rows::text);
end
$$;

-- -------------------------------------------- 11. Owner A checks once more

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', 'a0000000-0000-4000-8000-000000000001',
    'role', 'authenticated',
    'aud', 'authenticated'
  )::text,
  false
);

do $$
declare
  v_c1 uuid := public.phase4_get('C1');
  v_c2 uuid := public.phase4_get('C2');
  v_m public.community_memberships;
begin
  select * into v_m from public.community_memberships where community_id = v_c1 and user_id = 'a0000000-0000-4000-8000-000000000001';
  perform public.phase4_expect('17. Final state', 'T93 A owns C1 again', 'OWNER', v_m.role::text);
  perform public.phase4_expect('17. Final state', 'T94 A manages C1', 'true',
    public.can_manage_community(v_c1)::text);
  perform public.phase4_expect('17. Final state', 'T95 A still manages C2', 'true',
    public.can_manage_community(v_c2)::text);
end
$$;

-- ------------------------------------------------ 12. Remove what we made

reset role;
select set_config('request.jwt.claims', '', false);

delete from public.communities c
 where c.created_by in (
   'a0000000-0000-4000-8000-000000000001',
   'b0000000-0000-4000-8000-000000000002'
 );

delete from auth.users u
 where u.id in (
   'a0000000-0000-4000-8000-000000000001',
   'b0000000-0000-4000-8000-000000000002'
 );

drop function if exists public.phase4_expect(text, text, text, text);
drop function if exists public.phase4_set(text, uuid);
drop function if exists public.phase4_get(text);

-- ------------------------------------------------------- 13. The result

do $$
declare
  v_total bigint;
  v_failed bigint;
begin
  select count(*), count(*) filter (where result = 'FAIL')
    into v_total, v_failed
    from phase4_results;

  raise notice 'Phase 4 RLS test: % checks, % failed.', v_total, v_failed;
end
$$;

select seq, section, test, expected, actual, result
  from phase4_results
 order by seq;
