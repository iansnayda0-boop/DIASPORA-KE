-- 0020: Blocking (Phase 6, Stage 6.2 and 6.5).
--
-- A block is one row: blocker -> blocked. Self-blocks are rejected by a check.
-- A user can hold at most one block per target, so a duplicate insert fails.
--
-- Blocking policy implemented here and enforced by functions in later files:
--   1. No new connection request in either direction.
--   2. No new conversation and no new message in either direction.
--   3. Existing PENDING connection requests become CANCELLED.
--   4. Existing ACCEPTED connections become REMOVED.
--   5. Old messages stay stored. They are not destroyed.
--   6. Unblocking restores none of the above.
--
-- hidden_pair() keeps the Phase 5 signature and replaces the stub.

create table if not exists public.blocks (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),

  constraint blocks_not_self check (blocker_id <> blocked_id),
  constraint blocks_reason_length check (reason is null or char_length(reason) <= 500),
  constraint blocks_unique_pair unique (blocker_id, blocked_id)
);

create index if not exists blocks_blocker_idx on public.blocks (blocker_id);
create index if not exists blocks_blocked_idx on public.blocks (blocked_id);

-- ------------------------------------------------------------ hidden_pair

-- Symmetric: true when either user blocked the other. security definer so the
-- caller does not need a select policy on the other direction.
create or replace function public.hidden_pair(p_user_a uuid, p_user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.blocks b
    where (b.blocker_id = p_user_a and b.blocked_id = p_user_b)
       or (b.blocker_id = p_user_b and b.blocked_id = p_user_a)
  );
$$;

-- Both directions, for discovery filtering. Returns an array of user ids.
create or replace function public.blocked_user_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(distinct side.other_id), '{}'::uuid[])
  from (
    select b.blocked_id as other_id from public.blocks b where b.blocker_id = auth.uid()
    union
    select b.blocker_id as other_id from public.blocks b where b.blocked_id = auth.uid()
  ) as side;
$$;

-- --------------------------------------------------------------- block_user

create or replace function public.block_user(p_blocked uuid, p_reason text default null)
returns public.blocks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.blocks;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if p_blocked is null or p_blocked = v_uid then
    raise exception using errcode = 'P0001', message = 'CANNOT_BLOCK_SELF';
  end if;
  if not exists (select 1 from public.profiles p where p.user_id = p_blocked) then
    raise exception using errcode = 'P0001', message = 'USER_NOT_FOUND';
  end if;
  if p_reason is not null and char_length(btrim(p_reason)) > 500 then
    raise exception using errcode = 'P0001', message = 'REASON_TOO_LONG';
  end if;

  insert into public.blocks (blocker_id, blocked_id, reason)
  values (v_uid, p_blocked, nullif(btrim(coalesce(p_reason, '')), ''))
  returning * into v_row;

  -- Close the relationship cleanly: no pending request and no visible link.
  update public.connection_requests r
     set status = 'CANCELLED',
         cancelled_at = now(),
         updated_at = now()
   where r.status = 'PENDING'
     and ((r.sender_id = v_uid and r.recipient_id = p_blocked)
       or (r.sender_id = p_blocked and r.recipient_id = v_uid));

  update public.connection_requests r
     set status = 'REMOVED',
         removed_at = now(),
         updated_at = now()
   where r.status = 'ACCEPTED'
     and ((r.sender_id = v_uid and r.recipient_id = p_blocked)
       or (r.sender_id = p_blocked and r.recipient_id = v_uid));

  perform public.write_audit_event(
    v_uid,
    'BLOCK_CREATED',
    'USER',
    p_blocked::text,
    jsonb_build_object('block_id', v_row.id)
  );

  return v_row;
exception
  when unique_violation then
    raise exception using errcode = 'P0001', message = 'ALREADY_BLOCKED';
end;
$$;

-- ------------------------------------------------------------- unblock_user

create or replace function public.unblock_user(p_blocked uuid)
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

  delete from public.blocks b
   where b.blocker_id = v_uid and b.blocked_id = p_blocked;

  if not found then
    raise exception using errcode = 'P0001', message = 'NOT_BLOCKED';
  end if;

  perform public.write_audit_event(
    v_uid,
    'BLOCK_REMOVED',
    'USER',
    p_blocked::text,
    '{}'::jsonb
  );
end;
$$;

-- ------------------------------------------------------------- list_blocked

create or replace function public.list_blocked_users(p_limit integer default 50, p_offset integer default 0)
returns table (
  user_id uuid,
  full_name text,
  username text,
  avatar_path text,
  country text,
  city text,
  occupation text,
  blocked_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.user_id,
    p.full_name,
    p.username,
    p.avatar_path,
    p.country_of_residence,
    p.city_of_residence,
    p.occupation,
    b.created_at
  from public.blocks b
  join public.profiles p on p.user_id = b.blocked_id
  where b.blocker_id = auth.uid()
  order by b.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;
