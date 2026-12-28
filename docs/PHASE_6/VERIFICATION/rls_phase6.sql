-- Phase 6 RLS verification script.
--
-- Run this ONLY after migrations 0001–0028 are applied.
-- Run it with psql, not only the Supabase SQL editor, because the tests switch
-- the session role.
--   psql -f docs/PHASE_6/VERIFICATION/rls_phase6.sql "$DATABASE_URL"
--
-- Fill the ids below first. Account A and B must have an existing conversation
-- (open one through the API). The script does not change data: every test block
-- ends with ROLLBACK.

\set user_a  '00000000-0000-4000-8000-00000000000a'
\set user_b  '00000000-0000-4000-8000-00000000000b'
\set user_c  '00000000-0000-4000-8000-00000000000c'
\set mod_d   '00000000-0000-4000-8000-00000000000d'
\set conv_ab '00000000-0000-4000-8000-0000000000ab'

-- Test ids live in session settings so DO blocks can read them (psql does not
-- substitute :'variables' inside dollar-quoted blocks).
select
  set_config('test.a', :'user_a', false) as a,
  set_config('test.b', :'user_b', false) as b,
  set_config('test.c', :'user_c', false) as c,
  set_config('test.mod', :'mod_d', false) as mod,
  set_config('test.conv', :'conv_ab', false) as conv;

-- Small helper. It runs as the owner, before the role switch in each test.
create or replace function pg_temp.uid(kind text) returns uuid
language sql stable as $$ select current_setting('test.' || kind, true)::uuid $$;

-- ---------------------------------------------------------------------------
-- Test 1: a member reads their own conversation.
-- ---------------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.uid('a'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
begin
  if not exists (
    select 1 from public.conversations where id = pg_temp.uid('conv')
  ) then
    raise exception 'TEST 1 FAILED: member A cannot read their conversation';
  end if;
  raise notice 'TEST 1 PASSED: member A reads their conversation';
end $$;
rollback;

-- ---------------------------------------------------------------------------
-- Test 2: an unrelated member cannot see the conversation.
-- ---------------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.uid('c'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.conversations where id = pg_temp.uid('conv')) then
    raise exception 'TEST 2 FAILED: member C can read a conversation that is not theirs';
  end if;
  raise notice 'TEST 2 PASSED: unrelated member sees no conversation';
end $$;
rollback;

-- ---------------------------------------------------------------------------
-- Test 3: an unrelated member cannot read messages or call list_messages.
-- ---------------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.uid('c'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.messages where conversation_id = pg_temp.uid('conv')) then
    raise exception 'TEST 3a FAILED: member C can read another conversation''s messages';
  end if;
  begin
    perform public.list_messages(pg_temp.uid('conv'), null, null, 10);
    raise exception 'TEST 3b FAILED: member C could call list_messages';
  exception
    when others then
      if sqlerrm not like '%NOT_A_PARTICIPANT%' then
        raise exception 'TEST 3b FAILED with an unexpected error: %', sqlerrm;
      end if;
  end;
  raise notice 'TEST 3 PASSED: messages are isolated';
end $$;
rollback;

-- ---------------------------------------------------------------------------
-- Test 4: a member cannot insert a message directly.
-- ---------------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.uid('a'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
begin
  begin
    insert into public.messages (conversation_id, sender_id, content)
    values (pg_temp.uid('conv'), pg_temp.uid('a'), 'bypass attempt');
    raise exception 'TEST 4 FAILED: a direct message insert was allowed';
  exception
    when insufficient_privilege then
      raise notice 'TEST 4 PASSED: direct insert is denied';
  end;
end $$;
rollback;

-- ---------------------------------------------------------------------------
-- Test 5: block lists are private.
-- ---------------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.uid('a'), 'role', 'authenticated')::text, true);
set local role authenticated;
insert into public.blocks (blocker_id, blocked_id)
values (pg_temp.uid('a'), pg_temp.uid('b'));
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.uid('c'), 'role', 'authenticated')::text, true);
do $$
begin
  if exists (select 1 from public.blocks where blocker_id = pg_temp.uid('a')) then
    raise exception 'TEST 5 FAILED: an unrelated member can read another block list';
  end if;
  raise notice 'TEST 5 PASSED: block rows stay private';
end $$;
rollback;

-- ---------------------------------------------------------------------------
-- Test 6: reports and evidence stay private.
-- ---------------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.uid('a'), 'role', 'authenticated')::text, true);
set local role authenticated;
insert into public.reports (reporter_id, reported_user_id, target_type, target_id, reason)
values (pg_temp.uid('a'), pg_temp.uid('b'), 'USER', pg_temp.uid('b'), 'SPAM');
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.uid('b'), 'role', 'authenticated')::text, true);
do $$
begin
  if exists (select 1 from public.reports where reported_user_id = pg_temp.uid('b')) then
    raise exception 'TEST 6a FAILED: the reported member can read the report';
  end if;
end $$;
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.uid('c'), 'role', 'authenticated')::text, true);
do $$
begin
  if exists (select 1 from public.reports) then
    raise exception 'TEST 6b FAILED: an unrelated member can read reports';
  end if;
  if exists (select 1 from public.report_evidence) then
    raise exception 'TEST 6c FAILED: an ordinary member can read evidence';
  end if;
  if exists (select 1 from public.moderation_notes) then
    raise exception 'TEST 6d FAILED: an ordinary member can read moderation notes';
  end if;
  raise notice 'TEST 6 PASSED: report, evidence and note privacy hold';
end $$;
rollback;

-- ---------------------------------------------------------------------------
-- Test 7: moderation gates.
-- ---------------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.uid('mod'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
begin
  perform * from public.moderation_stats();
  raise notice 'TEST 7a PASSED: moderator can read statistics';
end $$;
rollback;

begin;
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.uid('c'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
begin
  begin
    perform * from public.moderation_stats();
    raise exception 'TEST 7b FAILED: an ordinary member could call moderation_stats';
  exception
    when others then
      if sqlerrm not like '%MODERATOR_ONLY%' then
        raise exception 'TEST 7b FAILED with an unexpected error: %', sqlerrm;
      end if;
      raise notice 'TEST 7b PASSED: ordinary member is denied';
  end;
end $$;
rollback;

-- ---------------------------------------------------------------------------
-- Test 8: audit records are not writable by clients.
-- ---------------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  jsonb_build_object('sub', pg_temp.uid('a'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
begin
  begin
    insert into public.audit_events (actor_id, action)
    values (pg_temp.uid('a'), 'FAKE');
    raise exception 'TEST 8 FAILED: a client could write an audit row';
  exception
    when insufficient_privilege then
      raise notice 'TEST 8 PASSED: audit rows are function-only';
  end;
end $$;
rollback;

\echo 'Phase 6 RLS script finished. Every block above should print PASSED.'
